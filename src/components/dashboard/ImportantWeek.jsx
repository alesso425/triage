import { Reply } from "lucide-react";
import FolderChip from "@/components/mail/FolderChip";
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

export default function ImportantWeek({ items = [], total = 0, busyId, onOpen, onReply }) {
  return (
    <section id="important" className="mt-10">
      <div className="flex items-baseline justify-between">
        <h2 className="font-display text-[26px] leading-none">Important this week</h2>
        <span className="font-mono text-[11px] text-muted-foreground">
          {items.length} of {total}
        </span>
      </div>
      <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
        Everything Triage flagged in the last seven days, including mail it has already sorted into
        a folder.
      </p>

      {items.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed border-border px-4 py-8 text-center text-[13px] text-muted-foreground">
          Nothing important in the last seven days.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-border/60 border-t border-border/60">
          {items.map((mail) => (
            <li key={mail.id} className="flex items-start gap-4 py-4">
              <div className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-secondary text-[11px] font-medium tracking-wide text-foreground/80">
                {initials(mail.from_name)}
              </div>
              <div
                role="button"
                tabIndex={0}
                onClick={() => onOpen(mail)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onOpen(mail);
                  }
                }}
                className="min-w-0 flex-1 cursor-pointer rounded-lg outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <div className="flex items-baseline gap-3">
                  <p className="truncate text-sm font-medium">{mail.from_name}</p>
                  <span className="ml-auto shrink-0 font-mono text-[11px] text-muted-foreground">
                    {receivedLabel(mail.received_at)}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-sm text-foreground/90">{mail.subject}</p>
                <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-muted-foreground">
                  {mail.summary || mail.preview}
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <ImportanceBadge />
                  <FolderChip name={mail.folder} />
                  {mail.reason ? (
                    <span className="text-[11px] text-muted-foreground">{mail.reason}</span>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                disabled={busyId === mail.id}
                onClick={() => onReply(mail)}
                className="mt-1 inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border/70 px-3 py-1.5 text-[11px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground disabled:opacity-50"
              >
                <Reply className="h-3 w-3" strokeWidth={1.75} />
                Reply
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}