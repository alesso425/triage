import { X } from "lucide-react";
import FolderChip from "@/components/mail/FolderChip";
import { receivedLabel } from "@/lib/format-date";

export default function TrackedList({ items, busyId, onOpen, onDismiss }) {
  return (
    <section>
      <h2 className="font-display text-[26px] leading-none">Worth tracking</h2>
      <p className="mt-2 text-[13px] text-muted-foreground">
        Important, but no reply needed yet. Open one to work on it in your inbox.
      </p>
      <ul className="mt-4 space-y-3">
        {items.map((mail) => (
          <li key={mail.id}>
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
              className="cursor-pointer rounded-2xl border border-border/60 bg-card px-4 py-3.5 outline-none transition-colors duration-200 hover:border-foreground/25 focus-visible:ring-1 focus-visible:ring-ring"
            >
              <div className="flex items-baseline justify-between gap-3">
                <p className="truncate text-[13px] font-medium">{mail.from_name}</p>
                <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                  {receivedLabel(mail.received_at)}
                </span>
              </div>
              <p className="mt-1 truncate text-[13px] text-foreground/85">{mail.subject}</p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 truncate text-[11px] text-[#8A6A2F]">
                  <span className="h-1 w-1 shrink-0 rounded-full bg-[#8A6A2F]" />
                  {mail.reason || mail.summary}
                </span>
                <span className="ml-auto shrink-0">
                  <FolderChip name={mail.folder} />
                </span>
              </div>
              <div className="mt-2 flex justify-end">
                <button
                  type="button"
                  disabled={busyId === mail.id}
                  onClick={(event) => {
                    event.stopPropagation();
                    onDismiss(mail);
                  }}
                  className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-muted-foreground/70 transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-50"
                >
                  <X className="h-3 w-3" strokeWidth={2} />
                  Tracking unnecessary
                </button>
              </div>
            </div>
          </li>
        ))}
        {items.length === 0 ? (
          <li className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-[13px] text-muted-foreground">
            Nothing flagged for watching.
          </li>
        ) : null}
      </ul>
    </section>
  );
}