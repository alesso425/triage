import FolderChip from "@/components/mail/FolderChip";
import SourceBadge from "@/components/mail/SourceBadge";
import { receivedLabel } from "@/lib/format-date";

export default function TrackedList({ items }) {
  return (
    <section>
      <h2 className="font-display text-[26px] leading-none">Worth tracking</h2>
      <p className="mt-2 text-[13px] text-muted-foreground">Important, but no reply needed yet.</p>
      <ul className="mt-4 space-y-3">
        {items.map((mail) => (
          <li key={mail.id} className="rounded-2xl border border-border/60 bg-card px-4 py-3.5">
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
              <span className="ml-auto flex shrink-0 items-center gap-2">
                <SourceBadge source={mail.source} />
                <FolderChip name={mail.folder} />
              </span>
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