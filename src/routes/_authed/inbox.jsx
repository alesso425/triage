import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import InboxRow from "@/components/inbox/InboxRow";
import { fileMessage, getInboxView, markHandled } from "@/lib/server-fns";

export const Route = createFileRoute("/_authed/inbox")({
  component: InboxPage,
  head: () => ({ meta: [{ title: "Inbox — Triage" }] }),
});

const SEGMENTS = [
  { id: "all", label: "Everything" },
  { id: "reply", label: "Needs reply", countKey: "reply" },
  { id: "important", label: "Important", countKey: "important" },
  { id: "unsorted", label: "Unsorted", countKey: "unsorted" },
];

const SECTIONS = [
  { id: "reply", title: "Needs reply", note: "Waiting on an answer from you." },
  { id: "important", title: "Important", note: "Worth reading, with where Triage put it." },
  { id: "unsorted", title: "Couldn’t be sorted", note: "No folder fit, so Triage left them in the inbox." },
];

const EMPTY_VIEW = { items: [], counts: {}, folders: [] };

function InboxPage() {
  const [query, setQuery] = useState("");
  const [segment, setSegment] = useState("all");
  const [view, setView] = useState(EMPTY_VIEW);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState(null);
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const timer = setTimeout(() => {
      getInboxView({ data: { query } })
        .then((result) => {
          if (active) setView(result);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 220);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  const refresh = () => getInboxView({ data: { query } }).then(setView);

  const move = async (mail, folder) => {
    setBusyId(mail.id);
    try {
      await fileMessage({ data: { id: mail.id, folder } });
      await refresh();
      setOpenId(null);
    } finally {
      setBusyId(null);
    }
  };

  const handled = async (mail) => {
    setBusyId(mail.id);
    try {
      await markHandled({ data: { id: mail.id } });
      await refresh();
      setOpenId(null);
    } finally {
      setBusyId(null);
    }
  };

  const items = view.items ?? [];
  const counts = view.counts ?? {};
  const visible = segment === "all" ? items : items.filter((mail) => mail.bucket === segment);
  const sections = SECTIONS.filter((section) => segment === "all" || section.id === segment);

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="font-display text-[42px] leading-none tracking-tight md:text-[52px]">
        Inbox
      </h1>
      <p className="mt-3 text-sm text-muted-foreground">
        Only what needs you: replies you owe, important reading, and mail Triage couldn’t place.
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
        <div className="flex gap-1 overflow-x-auto rounded-xl border border-border/70 bg-card p-1">
          {SEGMENTS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSegment(item.id)}
              className={cn(
                "shrink-0 rounded-lg px-3 py-1.5 text-xs transition-colors",
                segment === item.id
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {item.label}
              {item.countKey && counts[item.countKey] ? (
                <span
                  className={cn(
                    "ml-1.5 font-mono text-[10px]",
                    segment === item.id ? "text-background/70" : "text-muted-foreground/70"
                  )}
                >
                  {counts[item.countKey]}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </div>

      {loading && items.length === 0 ? (
        <p className="mt-16 text-center text-sm text-muted-foreground">Reading your inbox…</p>
      ) : null}

      {!loading && visible.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-border py-14 text-center">
          <p className="font-display text-2xl">
            {query ? "Nothing matches that search." : "Your inbox is clear."}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {query ? "Try a different sender, subject or word." : "No replies owed, nothing unsorted."}
          </p>
        </div>
      ) : null}

      {sections.map((section) => {
        const rows = visible.filter((mail) => mail.bucket === section.id);
        if (rows.length === 0) return null;
        return (
          <section key={section.id} className="mt-10">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-sm font-medium tracking-tight">{section.title}</h2>
              <span className="font-mono text-[11px] text-muted-foreground">{rows.length}</span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{section.note}</p>
            <ul className="mt-3 border-t border-border/60">
              {rows.map((mail) => (
                <InboxRow
                  key={mail.id}
                  mail={mail}
                  folders={view.folders ?? []}
                  open={openId === mail.id}
                  busy={busyId === mail.id}
                  onToggle={() => setOpenId(openId === mail.id ? null : mail.id)}
                  onMove={(folder) => move(mail, folder)}
                  onHandled={() => handled(mail)}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}