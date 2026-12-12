import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import FolderChip from "@/components/mail/FolderChip";
import MailExpandedPanel from "@/components/inbox/MailExpandedPanel";
import ImportanceBadge from "@/components/inbox/ImportanceBadge";
import { receivedLabel } from "@/lib/format-date";

function initials(name) {
  return (name || "?")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

export default function ReplyQueue({
  items,
  folders,
  openId,
  busyId,
  onToggle,
  onMove,
  onDelete,
  onHandled,
  onReadState,
  onOpenDetail,
  onReply,
}) {
  if (items.length === 0) {
    return (
      <div className="mt-4 rounded-2xl border border-dashed border-border py-14 text-center">
        <p className="font-display text-2xl">Nothing is waiting on you.</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Every message that needed a reply has one.
        </p>
      </div>
    );
  }

  return (
    <ul className="mt-2 divide-y divide-border/60 border-t border-border/60">
      {items.map((mail) => {
        const open = openId === mail.id;
        return (
          <li key={mail.id} className="group relative py-5">
            <span className="absolute -left-4 top-6 hidden h-8 w-px bg-[#B4512F]/60 sm:block" />
            <div
              role="button"
              tabIndex={0}
              aria-expanded={open}
              onClick={() => onToggle(mail.id)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onToggle(mail.id);
                }
              }}
              className="flex cursor-pointer items-start gap-4 outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <div className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-secondary text-[11px] font-medium tracking-wide text-foreground/80">
                {initials(mail.from_name)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-3">
                  <p className={cn("truncate text-sm", mail.is_read ? "font-medium" : "font-semibold")}>
                    {mail.from_name}
                    {!mail.is_read ? <span className="sr-only">, unread</span> : null}
                  </p>
                  <span className="ml-auto shrink-0 font-mono text-[11px] text-muted-foreground">
                    {receivedLabel(mail.received_at)}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-sm text-foreground/90">{mail.subject}</p>
                <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-muted-foreground">
                  {mail.summary || mail.preview}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {mail.importance === "high" ? <ImportanceBadge /> : null}
                  <FolderChip name={mail.folder} />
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
                busy={busyId === mail.id}
                className="mt-4 ml-0 sm:ml-[52px]"
                onMove={(folder) => onMove(mail, folder)}
                onDelete={() => onDelete(mail)}
                onHandled={() => onHandled(mail)}
                onReadState={() => onReadState(mail)}
                onOpenDetail={() => onOpenDetail(mail)}
                onReply={() => onReply(mail)}
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}