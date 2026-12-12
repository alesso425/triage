import { useEffect, useState } from "react";
import { FileText, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { deleteMailDraft, getMailDrafts } from "@/lib/server-fns";

function savedLabel(value) {
  const date = new Date(value || 0);
  if (Number.isNaN(date.getTime()) || !value) return "";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function DraftsDialog({ open, onClose, onResume, refreshKey }) {
  const [drafts, setDrafts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    setLoading(true);
    setError("");
    getMailDrafts()
      .then((result) => {
        if (active) setDrafts(result.items || []);
      })
      .catch((problem) => {
        if (active) setError(problem?.message || "Couldn’t load saved drafts.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, refreshKey]);

  const remove = async (draft) => {
    setBusyId(draft.id);
    setError("");
    try {
      await deleteMailDraft({ data: { id: draft.id } });
      setDrafts((items) => items.filter((item) => item.id !== draft.id));
    } catch (problem) {
      setError(problem?.message || "Couldn’t delete this draft.");
    } finally {
      setBusyId("");
    }
  };

  return (
    <Dialog open={Boolean(open)} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        className="max-w-xl gap-0 overflow-hidden border-border/70 bg-background p-0"
      >
        <div className="border-b border-border/70 px-6 pb-4 pr-14 pt-6">
          <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Saved work</p>
          <DialogTitle className="mt-1.5 font-display text-[24px] leading-tight tracking-tight">
            Drafts
          </DialogTitle>
        </div>
        <div className="max-h-[65vh] overflow-y-auto px-6 py-4">
          {loading ? (
            <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading drafts…
            </p>
          ) : null}
          {error ? <p role="alert" className="py-2 text-xs text-destructive">{error}</p> : null}
          {!loading && !error && !drafts.length ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No saved drafts.</p>
          ) : null}
          <ul className="divide-y divide-border/60">
            {drafts.map((draft) => {
              const label = draft.draft_type === "reply" ? "Reply" : "New email";
              const provider = draft.source === "gmail"
                ? "Gmail"
                : draft.source === "outlook"
                  ? "Outlook"
                  : "IMAP";
              const storageLabel = draft.provider_id
                ? `${provider} Drafts`
                : "Not yet saved to provider";
              const subject =
                draft.subject || draft.replyMail?.subject || draft.to || "Untitled draft";
              return (
                <li key={draft.id} className="flex items-center gap-3 py-3">
                  <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{subject}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {label} · {storageLabel}
                      {savedLabel(draft.saved_at) ? ` · Saved ${savedLabel(draft.saved_at)}` : ""}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={draft.draft_type === "reply" && !draft.replyMail}
                    onClick={() => onResume(draft)}
                    className="h-8 rounded-full px-3 text-[11px]"
                  >
                    Open
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete ${subject}`}
                    disabled={busyId === draft.id}
                    onClick={() => remove(draft)}
                    className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                  >
                    {busyId === draft.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  );
}
