import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { deleteRule, getFolders, saveRule, toggleRule } from "@/lib/server-fns";

export const Route = createFileRoute("/_authed/folders")({
  component: FoldersPage,
  head: () => ({ meta: [{ title: "Folders & rules — Triage" }] }),
});

function FoldersPage() {
  const [folders, setFolders] = useState([]);
  const [rules, setRules] = useState([]);
  const [matchValue, setMatchValue] = useState("");
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const data = await getFolders();
    setFolders(data.folders);
    setRules(data.rules);
    setTarget((current) => current || data.folders[0]?.name || "");
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const addRule = async () => {
    if (!matchValue.trim() || !target) return;
    setBusy(true);
    try {
      await saveRule({ data: { match_value: matchValue.trim(), target_folder: target } });
      setMatchValue("");
      await load();
    } finally {
      setBusy(false);
    }
  };

  const flip = async (rule) => {
    setRules((prev) =>
      prev.map((item) => (item.id === rule.id ? { ...item, enabled: !item.enabled } : item))
    );
    await toggleRule({ data: { id: rule.id, enabled: !rule.enabled } });
  };

  const remove = async (rule) => {
    setRules((prev) => prev.filter((item) => item.id !== rule.id));
    await deleteRule({ data: { id: rule.id } });
  };

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="font-display text-[42px] leading-none tracking-tight md:text-[52px]">
        Folders & rules
      </h1>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
        Triage files every message into these folders by itself. A rule below always wins — anything
        it doesn’t claim is sorted by Triage’s own reading.
      </p>
      <Link
        to="/setup"
        className="mt-4 inline-flex items-center gap-1.5 text-[12px] text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground"
      >
        Change which folders Triage uses
      </Link>

      <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {folders.map((folder) => (
          <div key={folder.id} className="rounded-2xl border border-border/60 bg-card px-5 py-4">
            <div className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: folder.tint }} />
              <p className="text-sm font-medium">{folder.name}</p>
            </div>
            <p className="mt-3 font-display text-[28px] leading-none">{folder.count}</p>
            <p className="mt-1 text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              messages
            </p>
          </div>
        ))}
        {folders.length === 0 ? (
          <p className="text-sm text-muted-foreground">Folders appear after your first sync.</p>
        ) : null}
      </div>

      <section className="mt-12">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-[26px] leading-none">Rules</h2>
          <span className="font-mono text-[11px] text-muted-foreground">
            {rules.filter((rule) => rule.enabled).length} active
          </span>
        </div>

        <ul className="mt-4 divide-y divide-border/60 border-y border-border/60">
          {rules.map((rule) => (
            <li key={rule.id} className="flex items-center gap-4 py-3.5">
              <button
                type="button"
                onClick={() => flip(rule)}
                aria-pressed={rule.enabled}
                className={cn(
                  "relative h-5 w-9 shrink-0 rounded-full transition-colors duration-200",
                  rule.enabled ? "bg-[#3F5B4A]" : "bg-border"
                )}
              >
                <span
                  className={cn(
                    "absolute top-0.5 h-4 w-4 rounded-full bg-card shadow-sm transition-transform duration-200",
                    rule.enabled ? "translate-x-4" : "translate-x-0.5"
                  )}
                />
              </button>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px]">When a message mentions “{rule.match_value}”</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  → {rule.target_folder} · {rule.matched_count || 0} filed
                </p>
              </div>
              <button
                type="button"
                onClick={() => remove(rule)}
                aria-label="Delete rule"
                className="rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            </li>
          ))}
          {rules.length === 0 ? (
            <li className="py-10 text-center text-[13px] text-muted-foreground">
              No rules yet — add one below.
            </li>
          ) : null}
        </ul>

        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          <Input
            value={matchValue}
            onChange={(event) => setMatchValue(event.target.value)}
            placeholder="Word, sender or domain to watch for"
            className="h-11 rounded-xl border-border/70 bg-card text-sm"
          />
          <select
            value={target}
            onChange={(event) => setTarget(event.target.value)}
            className="h-11 rounded-xl border border-border/70 bg-card px-3 text-sm text-foreground outline-none focus:border-foreground/40 sm:max-w-[180px]"
          >
            {folders.map((folder) => (
              <option key={folder.id} value={folder.name}>
                {folder.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={addRule}
            disabled={busy || !matchValue.trim() || !target}
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-foreground px-5 text-sm text-background transition-opacity hover:opacity-85 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" strokeWidth={2} />
            Add rule
          </button>
        </div>
      </section>
    </div>
  );
}