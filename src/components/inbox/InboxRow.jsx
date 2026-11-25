import { Check, ChevronDown, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import { receivedLabel } from "@/lib/format-date";
import MoveToFolderMenu from "@/components/inbox/MoveToFolderMenu";

const DOTS = {
  reply: "bg-[#B4512F]",
  important: "bg-[#3F5B4A]",
  unsorted: "border border-border bg-transparent",
};

const CHIPS = {
  reply: "bg-[#B4512F]/10 text-[#B4512F]",
  important: "bg-[#3F5B4A]/10 text-[#3F5B4A]",
  unsorted: "bg-secondary text-muted-foreground",
};

export default function InboxRow({ mail, folders, open, busy, onToggle, onMove, onHandled }) {
  const folder = mail.folder || "Inbox";
  const sorted = folder !== "Inbox";
  const bucket = mail.bucket || "unsorted";

  return (
    <li className={cn("border-b border-border/60", open && "bg-card")}>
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
              {sorted ? `Sorted to ${folder}` : "Not sorted"}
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
        <div className="mb-5 ml-[22px] mr-1 rounded-xl border border-border/70 bg-background p-4">
          <p className="text-[13px] leading-relaxed text-foreground/85">
            {mail.summary || mail.preview || "No preview was captured for this message."}
          </p>
          {mail.summary && mail.preview ? (
            <p className="mt-3 border-t border-border/60 pt-3 text-[12px] leading-relaxed text-muted-foreground">
              {mail.preview}
            </p>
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
            <MoveToFolderMenu
              folders={folders}
              current={folder}
              busy={busy}
              onSelect={onMove}
            />
            {mail.needs_reply ? (
              <button
                type="button"
                onClick={onHandled}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-3 py-1.5 text-[11px] text-background transition-opacity hover:opacity-85 disabled:opacity-50"
              >
                <Check className="h-3 w-3" strokeWidth={2.5} />
                Mark handled
              </button>
            ) : null}
            {mail.web_link ? (
              <a
                href={mail.web_link}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-border/80 px-3 py-1.5 text-[11px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
              >
                Open in Gmail
                <ExternalLink className="h-3 w-3" strokeWidth={2} />
              </a>
            ) : null}
          </div>
        </div>
      ) : null}
    </li>
  );
}