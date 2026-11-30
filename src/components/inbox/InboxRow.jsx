import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { receivedLabel } from "@/lib/format-date";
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
  open,
  busy,
  onToggle,
  onMove,
  onDelete,
  onHandled,
  onOpenDetail,
  onReply,
}) {
  const folder = mail.folder || "Inbox";
  const sorted = folder !== "Inbox";
  const bucket = mail.bucket || "unsorted";

  return (
    <li id={`mail-${mail.id}`} className={cn("border-b border-border/60", open && "bg-card")}>
      <div
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onClick={onToggle}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onToggle();
          }
        }}
        className="flex cursor-pointer items-start gap-4 py-4 pr-1 outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        <span className={cn("mt-2 h-1.5 w-1.5 shrink-0 rounded-full", DOTS[bucket])} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-3">
            <p className="truncate text-sm font-medium">{mail.from_name || mail.from_email}</p>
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
            {mail.reason ? (
              <span className="truncate text-[11px] text-muted-foreground/80">{mail.reason}</span>
            ) : null}
          </div>
        </div>
        <ChevronDown
          className={cn(
            "mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200",
            open && "rotate-180"
          )}
          strokeWidth={1.75}
        />
      </div>

      {open ? (
        <MailExpandedPanel
          mail={mail}
          folders={folders}
          busy={busy}
          className="mb-5 ml-[22px] mr-1"
          onMove={onMove}
          onDelete={onDelete}
          onHandled={onHandled}
          onOpenDetail={onOpenDetail}
          onReply={onReply}
        />
      ) : null}
    </li>
  );
}