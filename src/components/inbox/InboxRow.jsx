import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { receivedLabel } from "@/lib/format-date";
import ImportanceBadge from "@/components/inbox/ImportanceBadge";
import MailExpandedPanel from "@/components/inbox/MailExpandedPanel";

const DOTS = {
  reply: "bg-[#B4512F]",
  important: "bg-[#3F5B4A]",
  unsorted: "border border-border bg-transparent",
  pinned: "bg-[#8A6A2F]",
};

const CHIPS = {
  reply: "bg-[#B4512F]/10 text-[#B4512F]",
  important: "bg-[#3F5B4A]/10 text-[#3F5B4A]",
  unsorted: "bg-secondary text-muted-foreground",
  pinned: "bg-[#8A6A2F]/10 text-[#8A6A2F]",
};

export default function InboxRow({
  mail,
  folders,
  layout = "list",
  open,
  busy,
  selectable = true,
  selected,
  onSelect,
  onToggle,
  onMove,
  onArchive,
  onDelete,
  onHandled,
  onReadState,
  onOpenDetail,
  onReply,
}) {
  const folder = mail.folder || "Inbox";
  const sorted = folder !== "Inbox";
  const bucket = mail.bucket || "unsorted";

  return (
    <li
      id={`mail-${mail.id}`}
      className={cn(
        layout === "grid"
          ? "rounded-2xl border border-border/60 bg-card px-4"
          : "border-b border-border/60",
        open && layout === "list" && "bg-card"
      )}
    >
      <div className="flex items-start gap-3">
        {selectable ? (
          <input
            type="checkbox"
            checked={selected}
            onChange={onSelect}
            onClick={(event) => event.stopPropagation()}
            aria-label={`Select email from ${mail.from_name || mail.from_email || "unknown sender"}`}
            className="mt-5 h-3.5 w-3.5 shrink-0 cursor-pointer accent-[#3F5B4A]"
          />
        ) : null}
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className="flex min-w-0 flex-1 cursor-pointer items-start gap-4 py-4 pr-1 text-left outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          <span className={cn("mt-2 h-1.5 w-1.5 shrink-0 rounded-full", DOTS[bucket])} />
          <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-3">
            <p className={cn("truncate text-sm", mail.is_read ? "font-medium" : "font-semibold")}>
              {mail.from_name || mail.from_email}
              {!mail.is_read ? <span className="sr-only">, unread</span> : null}
            </p>
            <span className="ml-auto shrink-0 font-mono text-[11px] text-muted-foreground">
              {receivedLabel(mail.received_at)}
            </span>
          </div>
          <p className="mt-0.5 truncate text-sm text-foreground/85">{mail.subject}</p>
          <p className="mt-1 truncate text-[13px] text-muted-foreground">
            {mail.summary || mail.preview}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "shrink-0 rounded-full px-2.5 py-1 text-[11px] leading-none",
                CHIPS[bucket]
              )}
            >
              {bucket === "pinned" ? "Opened from Today" : sorted ? `Sorted to ${folder}` : "Not sorted"}
            </span>
            {mail.importance === "high" ? <ImportanceBadge /> : null}
          </div>
          </div>
          <ChevronDown
            className={cn(
              "mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200",
              open && "rotate-180"
            )}
            strokeWidth={1.75}
          />
        </button>
      </div>

      {open ? (
        <MailExpandedPanel
          mail={mail}
          folders={folders}
          busy={busy}
          className="mb-5 ml-[22px] mr-1"
          onMove={onMove}
          onArchive={onArchive}
          onDelete={onDelete}
          onHandled={onHandled}
          onReadState={onReadState}
          onOpenDetail={onOpenDetail}
          onReply={onReply}
        />
      ) : null}
    </li>
  );
}