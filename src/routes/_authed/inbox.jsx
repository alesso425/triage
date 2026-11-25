import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import FolderChip from "@/components/mail/FolderChip";
import { receivedLabel } from "@/lib/format-date";
import { listMessages } from "@/lib/server-fns";

export const Route = createFileRoute("/_authed/inbox")({
  component: InboxPage,
  head: () => ({ meta: [{ title: "Inbox — Triage" }] }),
});

const FILTERS = [
  { id: "all", label: "All" },
  { id: "reply", label: "Needs reply" },
  { id: "important", label: "Important" },
  { id: "filed", label: "Filed" },
];

const SOURCES = [
  { id: "gmail", label: "Gmail" },
  { id: "outlook", label: "Outlook" },
];

function InboxPage() {
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("gmail");
  const [filter, setFilter] = useState("all");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const timer = setTimeout(() => {
      listMessages({ data: { filter, query, source } })
        .then((result) => {
          if (active) setRows(result);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 220);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [filter, query, source]);

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="font-display text-[42px] leading-none tracking-tight md:text-[52px]">
        {source === "gmail" ? "Gmail" : "Outlook"}
      </h1>
      <p className="mt-3 text-sm text-muted-foreground">
        Everything synced from this mailbox, with what Triage decided about it.
      </p>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search sender, subject or body"
            className="h-11 rounded-xl border-border/70 bg-card pl-10 text-sm"
          />
        </div>
        <div className="flex gap-1 rounded-xl border border-border/70 bg-card p-1">
          {SOURCES.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSource(item.id)}
              className={cn(
                "shrink-0 rounded-lg px-3 py-1.5 text-xs transition-colors",
                source === item.id
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="flex gap-1 overflow-x-auto rounded-xl border border-border/70 bg-card p-1">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={cn(
                "shrink-0 rounded-lg px-3 py-1.5 text-xs transition-colors",
                filter === item.id
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <ul className="mt-8 divide-y divide-border/60 border-y border-border/60">
        {rows.map((mail) => (
          <li key={mail.id} className="flex items-start gap-4 py-4">
            <span
              className={cn(
                "mt-2 h-1.5 w-1.5 shrink-0 rounded-full",
                mail.needs_reply ? "bg-[#B4512F]" : "border border-border bg-transparent"
              )}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-3">
                <p className="truncate text-sm font-medium">{mail.from_name}</p>
                <span className="ml-auto shrink-0 font-mono text-[11px] text-muted-foreground">
                  {receivedLabel(mail.received_at)}
                </span>
              </div>
              <p className="mt-0.5 truncate text-sm text-foreground/85">{mail.subject}</p>
              <p className="mt-1 truncate text-[13px] text-muted-foreground">
                {mail.summary || mail.preview}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <FolderChip name={mail.folder} />
                {mail.reason ? (
                  <span className="text-[11px] text-muted-foreground/80">{mail.reason}</span>
                ) : null}
              </div>
            </div>
          </li>
        ))}
        {!loading && rows.length === 0 ? (
          <li className="py-16 text-center text-sm text-muted-foreground">
            {query ? "Nothing matches that search." : "No mail synced yet — run a sync from Today."}
          </li>
        ) : null}
        {loading && rows.length === 0 ? (
          <li className="py-16 text-center text-sm text-muted-foreground">Reading your inbox…</li>
        ) : null}
      </ul>
    </div>
  );
}