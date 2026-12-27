import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import ReplyThread from "@/components/inbox/ReplyThread";
import ReplyAttachments from "@/components/inbox/ReplyAttachments";
import { getMessageDetail, registerAttachment, saveMailDraft, sendReply } from "@/lib/server-fns";
import { base44 } from "@/api/base44Client";

export default function ReplyDialog({
  mail,
  draft,
  onClose,
  onSent,
  onDraftSaved,
}) {
  const mailId = mail?.id || "";
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(false);
  const [body, setBody] = useState("");
  const [cc, setCc] = useState("");
  const [bcc, setBcc] = useState("");
  const [showCopy, setShowCopy] = useState(false);
  const [files, setFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!mailId) return undefined;
    let active = true;
    setLoading(true);
    setBody(draft?.body || "");
    setCc(draft?.cc || "");
    setBcc(draft?.bcc || "");
    setShowCopy(Boolean(draft?.cc || draft?.bcc));
    setFiles(draft?.attachments || []);
    setError("");
    setSending(false);
    setSaving(false);
    setDetail(null);
    getMessageDetail({ data: { id: mailId } })
      .then((result) => {
        if (active) setDetail(result);
      })
      .catch(() => {
        if (active) setDetail(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [mailId, draft]);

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
    if (!body.trim() || sending) return;
    setSending(true);
    setError("");
    try {
      const result = await sendReply({
        data: {
          id: mailId,
          body: body.trim(),
          cc: cc.trim() || undefined,
          bcc: bcc.trim() || undefined,
          attachments: files,
          draft_id: draft?.id,
        },
      });
      onSent?.(result);
      onClose();
    } catch (problem) {
      setError(problem?.message || "Couldn’t send the reply.");
    } finally {
      setSending(false);
    }
  };

  const save = async () => {
    if (!mail?.source || saving || sending || uploading) return;
    setSaving(true);
    setError("");
    try {
      const saved = await saveMailDraft({
        data: {
          id: draft?.id,
          source: mail.source,
          draft_type: "reply",
          reply_to_id: mail.id,
          cc: cc.trim(),
          bcc: bcc.trim(),
          body,
          attachments: files,
        },
      });
      onDraftSaved?.(saved);
      onClose();
    } catch (problem) {
      setError(problem?.message || "Couldn’t save this reply draft.");
    } finally {
      setSaving(false);
    }
  };

  const to = mail?.from_email || mail?.from_name || "";

  return (
    <Dialog
      open={Boolean(mail)}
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
            <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Reply</p>
            <DialogTitle className="mt-1.5 font-display text-[24px] leading-tight tracking-tight">
              To {mail?.from_name || to || "this sender"}
            </DialogTitle>
          </div>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
            <ReplyThread detail={detail} mail={mail} loading={loading} />

            <div className="space-y-2">
              <div className="flex items-center gap-2 rounded-lg border border-border/70 bg-card px-3 py-2">
                <span className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                  To
                </span>
                <span className="min-w-0 flex-1 truncate text-[13px] text-foreground/85">{to}</span>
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

              <Textarea
                value={body}
                onChange={(event) => setBody(event.target.value)}
                placeholder="Write your reply…"
                rows={8}
                className="min-h-[160px] resize-y rounded-lg text-[13.5px] leading-relaxed"
              />
            </div>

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
              disabled={!mail?.source || sending || uploading || saving}
              className="h-9 rounded-full px-4 text-[12px]"
            >
              {saving ? "Saving…" : "Save as Draft"}
            </Button>
            <Button
              type="button"
              onClick={send}
              disabled={!body.trim() || sending || uploading}
              className="h-9 rounded-full px-4 text-[12px]"
            >
              {sending ? "Sending…" : "Send reply"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}