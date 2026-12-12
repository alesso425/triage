import { Archive, Check, Mail, MailOpen, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import MoveToFolderMenu from "@/components/inbox/MoveToFolderMenu";
import MailActionsMenu from "@/components/inbox/MailActionsMenu";
import ImportanceBadge from "@/components/inbox/ImportanceBadge";

// The one set of per-message actions, shared by Inbox and Today so both tabs
// offer exactly the same options for a single email.
export default function MailExpandedPanel({
  mail,
  folders,
  busy,
  className,
  onMove,
  onDelete,
  onArchive,
  onHandled,
  onReadState,
  onOpenDetail,
  onReply,
}) {
  const folder = mail.folder || "Inbox";

  return (
    <div className={cn("rounded-xl border border-border/70 bg-background p-4", className)}>
      <p className="text-[13px] leading-relaxed text-foreground/85">
        {mail.summary || mail.preview || "No preview was captured for this message."}
      </p>
      {mail.summary && mail.preview ? (
        <p className="mt-3 border-t border-border/60 pt-3 text-[12px] leading-relaxed text-muted-foreground">
          {mail.preview}
        </p>
      ) : null}

      {mail.reason ? (
        <div className="mt-4 rounded-xl border border-[#8A6A2F]/20 bg-[#8A6A2F]/5 p-3">
          <div className="flex flex-wrap items-center gap-2">
            {mail.importance === "high" ? <ImportanceBadge /> : null}
            <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-[#8A6A2F]">
              Why Triage flagged this
            </p>
          </div>
          <p className="mt-2 text-[12px] leading-relaxed text-foreground/85">{mail.reason}</p>
        </div>
      ) : null}

      <div className="mt-4 grid gap-1.5 text-[11px] text-muted-foreground sm:grid-cols-2">
        <p className="truncate">
          From <span className="text-foreground/80">{mail.from_email}</span>
        </p>
        <p className="truncate">
          Filed in <span className="text-foreground/80">{folder}</span>
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <MoveToFolderMenu folders={folders} current={folder} busy={busy} onSelect={onMove} />
        <button
          type="button"
          onClick={onArchive}
          disabled={busy}
          title="Archive email"
          aria-label="Archive email"
          className="inline-flex h-8 items-center justify-center gap-1.5 rounded-full border border-border/80 px-2.5 text-[11px] text-muted-foreground transition-colors duration-200 hover:border-foreground/30 hover:text-foreground disabled:opacity-50"
        >
          <Archive className="h-3.5 w-3.5" strokeWidth={1.75} />
          Archive
        </button>
        <button
          type="button"
          onClick={onReadState}
          disabled={busy}
          title={mail.is_read ? "Mark unread" : "Mark read"}
          aria-label={mail.is_read ? "Mark unread" : "Mark read"}
          className="inline-flex h-8 items-center justify-center gap-1.5 rounded-full border border-border/80 px-2.5 text-[11px] text-muted-foreground transition-colors duration-200 hover:border-foreground/30 hover:text-foreground disabled:opacity-50"
        >
          {mail.is_read ? (
            <Mail className="h-3.5 w-3.5" strokeWidth={1.75} />
          ) : (
            <MailOpen className="h-3.5 w-3.5" strokeWidth={1.75} />
          )}
          {mail.is_read ? "Mark unread" : "Mark read"}
        </button>
        <button
          type="button"
          onClick={onDelete}
          disabled={busy}
          title="Delete email"
          aria-label="Delete email"
          className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border/80 text-muted-foreground transition-colors duration-200 hover:border-destructive/40 hover:text-destructive disabled:opacity-50"
        >
          <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
        </button>
        {mail.needs_reply ? (
          <button
            type="button"
            onClick={onHandled}
            disabled={busy}
            title="Mark handled"
            aria-label="Mark handled"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border/80 text-muted-foreground transition-colors duration-200 hover:border-foreground/30 hover:text-foreground disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" strokeWidth={2.25} />
          </button>
        ) : null}
        <MailActionsMenu
          webLink={mail.web_link}
          onOpenDetail={onOpenDetail}
          onReply={onReply}
        />
      </div>
    </div>
  );
}