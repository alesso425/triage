import { ArrowRight, Check } from "lucide-react";
import FolderChip from "@/components/mail/FolderChip";
import SourceBadge from "@/components/mail/SourceBadge";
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

export default function ReplyQueue({ items, onHandled, onFile }) {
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
      {items.map((mail) => (
        <li key={mail.id} className="group relative py-5">
          <span className="absolute -left-4 top-6 hidden h-8 w-px bg-[#B4512F]/60 sm:block" />
          <div className="flex items-start gap-4">
            <div className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-secondary text-[11px] font-medium tracking-wide text-foreground/80">
              {initials(mail.from_name)}
            </div>
            <div className="min-w-0 flex-1">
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
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {mail.reason ? (
                  <span className="rounded-full bg-[#B4512F]/10 px-2.5 py-1 text-[11px] font-medium leading-none text-[#B4512F]">
                    {mail.reason}
                  </span>
                ) : null}
                <SourceBadge source={mail.source} />
                <FolderChip name={mail.folder} />
                <div className="ml-auto flex items-center gap-1.5 opacity-100 transition-opacity duration-200 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
                  {mail.suggested_folder && mail.suggested_folder !== mail.folder ? (
                    <button
                      type="button"
                      onClick={() => onFile(mail.id, mail.suggested_folder)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border/80 px-3 py-1.5 text-[11px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
                    >
                      <ArrowRight className="h-3 w-3" strokeWidth={2} />
                      File to {mail.suggested_folder}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => onHandled(mail.id)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-3 py-1.5 text-[11px] text-background transition-opacity hover:opacity-85"
                  >
                    <Check className="h-3 w-3" strokeWidth={2.5} />
                    Handled
                  </button>
                </div>
              </div>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}