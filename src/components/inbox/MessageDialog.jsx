import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { AlertCircle, CalendarPlus, Loader2, RotateCcw } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import MessageBody from "@/components/inbox/MessageBody";
import MessageImages from "@/components/inbox/MessageImages";
import MessageAttachments from "@/components/inbox/MessageAttachments";
import LinkConfirmDialog from "@/components/inbox/LinkConfirmDialog";
import ImportanceBadge from "@/components/inbox/ImportanceBadge";
import { extractCalendarEventDraft, getMessageDetail } from "@/lib/server-fns";
import { MAX_CALENDAR_EVENT_EMAIL_TEXT_LENGTH } from "@/lib/calendar-event-extraction";

function formatWhen(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function htmlToPlainText(value) {
  if (!value) return "";
  const container = document.createElement("div");
  container.innerHTML = value;
  return (container.innerText || container.textContent || "")
    .replace(/\u00a0/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export default function MessageDialog({ mail, onClose }) {
  const navigate = useNavigate();
  const mailId = mail?.id || "";
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [pendingLink, setPendingLink] = useState("");
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState("");
  const extractionAttempt = useRef(0);

  useEffect(() => {
    if (!mailId) return undefined;
    extractionAttempt.current += 1;
    let active = true;
    setLoading(true);
    setError("");
    setExtractError("");
    setExtracting(false);
    setDetail(null);
    getMessageDetail({ data: { id: mailId } })
      .then((result) => {
        if (active) setDetail(result);
      })
      .catch((problem) => {
        if (active) setError(problem?.message || "Couldn’t load this email.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      extractionAttempt.current += 1;
    };
  }, [mailId, attempt]);

  const close = () => {
    extractionAttempt.current += 1;
    setPendingLink("");
    setDetail(null);
    setError("");
    setExtractError("");
    setExtracting(false);
    onClose();
  };

  const createCalendarDraft = async () => {
    if (!detail || extracting) return;
    const requestId = ++extractionAttempt.current;
    setExtracting(true);
    setExtractError("");
    try {
      const body = detail.bodyText?.trim() || htmlToPlainText(detail.bodyHtml);
      const suggestion = await extractCalendarEventDraft({
        data: {
          subject: String(detail.subject || "").slice(0, 300),
          fromName: String(detail.from_name || "").slice(0, 200),
          fromEmail: String(detail.from_email || "").slice(0, 254),
          receivedAt: String(detail.date || "").slice(0, 40),
          to: (detail.to || []).slice(0, 12).map((value) => String(value).slice(0, 254)),
          cc: (detail.cc || []).slice(0, 12).map((value) => String(value).slice(0, 254)),
          body: body.slice(0, MAX_CALENDAR_EVENT_EMAIL_TEXT_LENGTH),
        },
      });
      if (requestId !== extractionAttempt.current) return;
      await navigate({ to: "/calendar", state: { calendarDraft: suggestion } });
    } catch (problem) {
      if (requestId === extractionAttempt.current) {
        setExtractError(problem?.message || "Couldn’t suggest a calendar event.");
      }
    } finally {
      if (requestId === extractionAttempt.current) setExtracting(false);
    }
  };

  const from = detail?.from_name || mail?.from_name || mail?.from_email || "";
  const fromEmail = detail?.from_email || mail?.from_email || "";
  const subject = detail?.subject || mail?.subject || "(no subject)";
  const when = formatWhen(detail?.date || mail?.received_at);
  const to = detail?.to ?? [];
  const cc = detail?.cc ?? [];

  return (
    <Dialog
      open={Boolean(mail)}
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        className="max-w-3xl gap-0 overflow-hidden border-border/70 bg-background p-0"
      >
        <div className="flex max-h-[86vh] flex-col">
          <div className="shrink-0 border-b border-border/70 px-6 pb-4 pr-14 pt-6">
            {when ? (
              <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                {when}
              </p>
            ) : null}
            <DialogTitle className="mt-2 font-display text-[26px] leading-tight tracking-tight">
              {subject}
            </DialogTitle>
            <p className="mt-2 truncate text-[13px] text-foreground/85">
              {from}
              {fromEmail && fromEmail !== from ? (
                <span className="text-muted-foreground"> · {fromEmail}</span>
              ) : null}
            </p>
            {mail?.reason ? (
              <div className="mt-3 rounded-xl border border-[#8A6A2F]/20 bg-[#8A6A2F]/5 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  {mail.importance === "high" ? <ImportanceBadge /> : null}
                  <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-[#8A6A2F]">
                    Why Triage flagged this
                  </p>
                </div>
                <p className="mt-2 text-[12px] leading-relaxed text-foreground/85">
                  {mail.reason}
                </p>
              </div>
            ) : null}
            {to.length ? (
              <p className="mt-1 truncate text-[11px] text-muted-foreground">To {to.join(", ")}</p>
            ) : null}
            {cc.length ? (
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">Cc {cc.join(", ")}</p>
            ) : null}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
            {loading ? (
              <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2} />
                Opening the full email…
              </p>
            ) : null}

            {error ? (
              <div className="rounded-xl border border-border/70 bg-card p-4">
                <p className="flex items-start gap-2 text-[13px] text-foreground">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B4512F]" strokeWidth={1.75} />
                  {error}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setAttempt((value) => value + 1)}
                  className="mt-3 h-8 rounded-full border-border/80 px-3 text-[11px] font-normal"
                >
                  <RotateCcw className="mr-1.5 h-3 w-3" strokeWidth={2} />
                  Try again
                </Button>
              </div>
            ) : null}

            {detail ? (
              <div className="space-y-8">
                <div className="space-y-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={extracting}
                    onClick={createCalendarDraft}
                    className="rounded-full"
                  >
                    <CalendarPlus className="mr-2 h-3.5 w-3.5" strokeWidth={1.75} />
                    {extracting ? "Suggesting event…" : "Create calendar draft"}
                  </Button>
                  {extracting ? <p role="status" className="text-xs text-muted-foreground">Reviewing the email for event details…</p> : null}
                  {extractError ? <p role="alert" className="text-xs text-destructive">{extractError}</p> : null}
                </div>
                <MessageBody html={detail.bodyHtml} text={detail.bodyText} onLink={setPendingLink} />
                <MessageImages images={detail.images ?? []} onOpen={setPendingLink} />
                <MessageAttachments items={detail.attachments ?? []} />
              </div>
            ) : null}
          </div>
        </div>
      </DialogContent>

      <LinkConfirmDialog href={pendingLink} onClose={() => setPendingLink("")} />
    </Dialog>
  );
}