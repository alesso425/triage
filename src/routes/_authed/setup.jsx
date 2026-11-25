import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Check, Plus, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { completeSetup, getSetupState } from "@/lib/server-fns";

export const Route = createFileRoute("/_authed/setup")({
  component: SetupPage,
  head: () => ({ meta: [{ title: "Set up filing — Triage" }] }),
});

const SYSTEM_FOLDERS = new Set([
  "inbox",
  "drafts",
  "sent items",
  "deleted items",
  "junk email",
  "outbox",
  "archive",
  "conversation history",
  "sync issues",
  "notes",
  "rss feeds",
  "clutter",
  "conflicts",
]);

function SetupPage() {
  const navigate = useNavigate();
  const [state, setState] = useState(null);
  const [selected, setSelected] = useState([]);
  const [newNames, setNewNames] = useState([]);
  const [custom, setCustom] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getSetupState().then((data) => {
      setState(data);
      const chosen = new Set(data.chosen.map((name) => name.toLowerCase()));
      setSelected(
        data.outlookFolders
          .filter((folder) => chosen.has(folder.name.toLowerCase()))
          .map((folder) => folder.id)
      );
      const reused = new Set(data.outlookFolders.map((folder) => folder.name.toLowerCase()));
      setNewNames(
        data.complete
          ? data.chosen.filter((name) => !reused.has(name.toLowerCase()))
          : data.suggestions.slice(0, 4)
      );
    });
  }, []);

  const toggleExisting = (id) =>
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id]
    );

  const addCustom = () => {
    const name = custom.trim();
    if (!name) return;
    setNewNames((prev) =>
      prev.some((value) => value.toLowerCase() === name.toLowerCase()) ? prev : [...prev, name]
    );
    setCustom("");
  };

  const finish = async () => {
    setSaving(true);
    try {
      await completeSetup({ data: { existing: selected, newFolders: newNames } });
      navigate({ to: "/", replace: true });
    } finally {
      setSaving(false);
    }
  };

  const folders = (state?.outlookFolders ?? []).filter(
    (folder) => folder.name && !SYSTEM_FOLDERS.has(folder.name.toLowerCase())
  );
  const total = selected.length + newNames.length;

  return (
    <div className="mx-auto max-w-3xl">
      <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Before we start</p>
      <h1 className="mt-3 font-display text-[40px] leading-[1.03] tracking-tight md:text-[52px]">
        Where should your mail live?
      </h1>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
        Triage reads each message and files it itself. Tell it which folders it may use — the ones
        already in your mailbox, new ones it should create, or both.
      </p>

      <section className="mt-10">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-[24px] leading-none">Already in your mailbox</h2>
          <span className="font-mono text-[11px] text-muted-foreground">
            {folders.length} found
          </span>
        </div>

        {state && !state.connected ? (
          <div className="mt-4 rounded-2xl border border-[#B4512F]/25 bg-[#B4512F]/[0.04] px-5 py-4">
            <p className="text-sm font-medium">Outlook isn’t linked yet</p>
            <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
              Approve the Microsoft connection in your Base44 chat to see your folders. You can still
              choose new folders now — they’ll be created on your first sync.
            </p>
          </div>
        ) : null}

        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {folders.map((folder) => {
            const active = selected.includes(folder.id);
            return (
              <button
                key={folder.id}
                type="button"
                onClick={() => toggleExisting(folder.id)}
                className={cn(
                  "flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors duration-200",
                  active
                    ? "border-foreground bg-foreground text-background"
                    : "border-border/70 bg-card hover:border-foreground/30"
                )}
              >
                <span
                  className={cn(
                    "grid h-4 w-4 shrink-0 place-items-center rounded-[5px] border",
                    active ? "border-background/60 bg-background/15" : "border-border"
                  )}
                >
                  {active ? <Check className="h-3 w-3" strokeWidth={3} /> : null}
                </span>
                <span className="min-w-0 flex-1 truncate text-[13px]">{folder.name}</span>
                <span
                  className={cn(
                    "shrink-0 font-mono text-[10px]",
                    active ? "text-background/70" : "text-muted-foreground"
                  )}
                >
                  {folder.count}
                </span>
              </button>
            );
          })}
          {state && state.connected && folders.length === 0 ? (
            <p className="text-[13px] text-muted-foreground">
              No custom folders in this mailbox yet — create some below.
            </p>
          ) : null}
        </div>
      </section>

      <section className="mt-10">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-[24px] leading-none">New folders to create</h2>
          <span className="font-mono text-[11px] text-muted-foreground">{newNames.length} new</span>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {newNames.map((name) => (
            <span
              key={name}
              className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card py-1.5 pl-3 pr-1.5 text-[13px]"
            >
              {name}
              <button
                type="button"
                onClick={() =>
                  setNewNames((prev) => prev.filter((value) => value !== name))
                }
                aria-label={`Remove ${name}`}
                className="grid h-5 w-5 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                <X className="h-3 w-3" strokeWidth={2.5} />
              </button>
            </span>
          ))}
          {newNames.length === 0 ? (
            <span className="text-[13px] text-muted-foreground">
              None — mail will only go into folders you already have.
            </span>
          ) : null}
        </div>

        {state && state.suggestions.some((name) => !newNames.includes(name)) ? (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {state.suggestions
              .filter((name) => !newNames.includes(name))
              .map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => setNewNames((prev) => [...prev, name])}
                  className="rounded-full border border-dashed border-border px-3 py-1.5 text-[12px] text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground"
                >
                  + {name}
                </button>
              ))}
          </div>
        ) : null}

        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <Input
            value={custom}
            onChange={(event) => setCustom(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") addCustom();
            }}
            placeholder="Name a folder of your own"
            className="h-11 rounded-xl border-border/70 bg-card text-sm"
          />
          <button
            type="button"
            onClick={addCustom}
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-border/70 px-4 text-sm transition-colors hover:border-foreground/40"
          >
            <Plus className="h-4 w-4" strokeWidth={2} />
            Add
          </button>
        </div>
      </section>

      <div className="mt-12 flex flex-wrap items-center gap-4 border-t border-border/60 pt-6">
        <button
          type="button"
          onClick={finish}
          disabled={saving || total === 0}
          className="inline-flex h-11 items-center justify-center rounded-full bg-foreground px-6 text-sm text-background transition-opacity hover:opacity-85 disabled:opacity-40"
        >
          {saving ? "Setting up" : `Start filing with ${total} folders`}
        </button>
        <p className="text-[12px] text-muted-foreground">
          You can change this any time from Folders &amp; rules.
        </p>
      </div>
    </div>
  );
}