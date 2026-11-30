import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import ReplyAttachments from "@/components/inbox/ReplyAttachments";
import { sendNewMessage } from "@/lib/server-fns";
import { base44 } from "@/api/base44Client";

export default function ComposeDialog({ open, onClose, onSent }) {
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

  useEffect(() => {
    if (!open) return;
    setTo("");
    setSubject("");
    setCc("");
    setBcc("");
    setShowCopy(false);
    setBody("");
    setFiles([]);
    setError("");
    setSending(false);
  }, [open]);

  const attach = async (picked) => {
    const list = Array.from(picked ?? []).slice(0, 5 - files.length);
    if (!list.length) return;
    setUploading(true);
    setError("");
    try {
      const uploaded = [];
      for (const file of list) {
        const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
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
    if (!to.trim() || !body.trim() || sending) return;
    setSending(true);
    setError("");
    try {
      await sendNewMessage({
        data: {
          to: to.trim(),
          cc: cc.trim() || undefined,
          bcc: bcc.trim() || undefined,
          subject: subject.trim() || undefined,
          body: body.trim(),
          attachments: files,
        },
      });
      onSent?.();
      onClose();
    } catch (problem) {
      setError(problem?.message || "Couldn’t send the email.");
    } finally {
      setSending(false);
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
              onClick={send}
              disabled={!to.trim() || !body.trim() || sending || uploading}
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