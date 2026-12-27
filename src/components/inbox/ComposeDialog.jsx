import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import ReplyAttachments from "@/components/inbox/ReplyAttachments";
import {
  getMailboxes,
  registerAttachment,
  saveMailDraft,
  sendNewMessage,
} from "@/lib/server-fns";
import { base44 } from "@/api/base44Client";

export default function ComposeDialog({
  open,
  draft,
  onClose,
  onSent,
  onDraftSaved,
}) {
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [cc, setCc] = useState("");
  const [bcc, setBcc] = useState("");
  const [showCopy, setShowCopy] = useState(false);
  const [body, setBody] = useState("");
  const [files, setFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [mailbox, setMailbox] = useState(null);
  const [mailboxLoading, setMailboxLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTo(draft?.to || "");
    setSubject(draft?.subject || "");
    setCc(draft?.cc || "");
    setBcc(draft?.bcc || "");
    setShowCopy(Boolean(draft?.cc || draft?.bcc));
    setBody(draft?.body || "");
    setFiles(draft?.attachments || []);
    setError("");
    setSending(false);
    setSaving(false);
  }, [open, draft]);

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    setMailbox(null);
    setMailboxLoading(true);
    getMailboxes()
      .then(({ focused, accounts }) => {
        if (!active) return;
        const selected = accounts.find(
          (account) => account.source === (draft?.source || focused)
        );
        if (!selected) {
          setError("Connect a mailbox before composing an email.");
          return;
        }
        setMailbox(selected);
      })
      .catch(() => {
        if (active) setError("Couldn’t load the selected sending mailbox. Try again.");
      })
      .finally(() => {
        if (active) setMailboxLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, draft?.source]);

  const attach = async (picked) => {
    const list = Array.from(picked ?? []).slice(0, 5 - files.length);
    if (!list.length) return;
    setUploading(true);
    setError("");
    try {
      const uploaded = [];
      for (const file of list) {
        const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
        // Recorded against this visitor, so only they can send it.
        await registerAttachment({ data: { file_uri, name: file.name } });
        uploaded.push({ file_uri, name: file.name });
      }
      setFiles((current) => [...current, ...uploaded]);
    } catch {
      setError("Couldn’t attach that file. Try another one.");
    } finally {
      setUploading(false);
    }
  };

  const send = async () => {
    if (!mailbox || !to.trim() || !body.trim() || sending) return;
    setSending(true);
    setError("");
    try {
      const result = await sendNewMessage({
        data: {
          source: mailbox.source,
          to: to.trim(),
          cc: cc.trim() || undefined,
          bcc: bcc.trim() || undefined,
          subject: subject.trim() || undefined,
          body: body.trim(),
          attachments: files,
          draft_id: draft?.id,
        },
      });
      onSent?.(result);
      onClose();
    } catch (problem) {
      setError(problem?.message || "Couldn’t send the email.");
    } finally {
      setSending(false);
    }
  };

  const save = async () => {
    if (!mailbox || saving || sending || uploading) return;
    setSaving(true);
    setError("");
    try {
      const saved = await saveMailDraft({
        data: {
          id: draft?.id,
          source: mailbox.source,
          draft_type: "compose",
          to: to.trim(),
          cc: cc.trim(),
          bcc: bcc.trim(),
          subject: subject.trim(),
          body,
          attachments: files,
        },
      });
      onDraftSaved?.(saved);
      onClose();
    } catch (problem) {
      setError(problem?.message || "Couldn’t save this draft.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={Boolean(open)}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        className="max-w-2xl gap-0 overflow-hidden border-border/70 bg-background p-0"
      >
        <div className="flex max-h-[88vh] flex-col">
          <div className="shrink-0 border-b border-border/70 px-6 pb-4 pr-14 pt-6">
            <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
              New email
            </p>
            <DialogTitle className="mt-1.5 font-display text-[24px] leading-tight tracking-tight">
              Write a message
            </DialogTitle>
          </div>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-5">
            <div className="flex items-center gap-3 rounded-lg border border-foreground/15 bg-secondary/60 px-3 py-2.5">
              <span className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                From
              </span>
              <div className="min-w-0">
                <p className="truncate text-[12px] font-medium text-foreground">
                  {mailboxLoading
                    ? "Loading mailbox…"
                    : mailbox?.label || "No mailbox selected"}
                </p>
                {mailbox?.email ? (
                  <p className="truncate text-[11px] text-muted-foreground">{mailbox.email}</p>
                ) : null}
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-lg border border-border/70 bg-card px-3 py-2">
              <span className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                To
              </span>
              <Input
                value={to}
                onChange={(event) => setTo(event.target.value)}
                placeholder="name@example.com — separate addresses with commas"
                className="h-7 flex-1 border-0 bg-transparent px-0 text-[13px] shadow-none focus-visible:ring-0"
              />
              <button
                type="button"
                onClick={() => setShowCopy((value) => !value)}
                className="shrink-0 text-[11px] text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground"
              >
                Cc / Bcc
              </button>
            </div>

            {showCopy ? (
              <div className="space-y-2">
                <Input
                  value={cc}
                  onChange={(event) => setCc(event.target.value)}
                  placeholder="Cc — separate addresses with commas"
                  className="h-9 rounded-lg text-[13px]"
                />
                <Input
                  value={bcc}
                  onChange={(event) => setBcc(event.target.value)}
                  placeholder="Bcc — separate addresses with commas"
                  className="h-9 rounded-lg text-[13px]"
                />
              </div>
            ) : null}

            <Input
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              placeholder="Subject"
              className="h-9 rounded-lg text-[13px]"
            />

            <Textarea
              value={body}
              onChange={(event) => setBody(event.target.value)}
              placeholder="Write your email…"
              rows={10}
              className="min-h-[200px] resize-y rounded-lg text-[13.5px] leading-relaxed"
            />

            <ReplyAttachments
              files={files}
              busy={uploading}
              onAttach={attach}
              onRemove={(uri) => setFiles((current) => current.filter((file) => file.file_uri !== uri))}
            />

            {error ? <p className="text-[12px] text-destructive">{error}</p> : null}
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border/70 px-6 py-4">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="h-9 rounded-full px-4 text-[12px]"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={save}
              disabled={!mailbox || mailboxLoading || sending || uploading || saving}
              className="h-9 rounded-full px-4 text-[12px]"
            >
              {saving ? "Saving…" : "Save as Draft"}
            </Button>
            <Button
              type="button"
              onClick={send}
              disabled={!mailbox || mailboxLoading || !to.trim() || !body.trim() || sending || uploading}
              className="h-9 rounded-full px-4 text-[12px]"
            >
              {sending ? "Sending…" : "Send email"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}