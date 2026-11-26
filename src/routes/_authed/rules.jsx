import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Plus, RefreshCw, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { deleteRule, getFolders, rerunAutomation, saveRule, toggleRule } from "@/lib/server-fns";

export const Route = createFileRoute("/_authed/rules")({
  component: RulesPage,
  head: () => ({ meta: [{ title: "Rules — Triage" }] }),
});

function RulesPage() {
  const [folders, setFolders] = useState([]);
  const [rules, setRules] = useState([]);
  const [matchValue, setMatchValue] = useState("");
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [rerunning, setRerunning] = useState(false);
  const [note, setNote] = useState("");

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

  const rerun = async () => {
    setRerunning(true);
    setNote("");
    try {
      const result = await rerunAutomation();
      if (result.error) {
        setNote(result.error);
      } else if (result.needsSetup) {
        setNote("Choose your folders in Setup Triage first.");
      } else {
        setNote(
          `Re-read ${result.scanned} messages · sorted ${result.classified} · filed ${result.filed}`
        );
        await load();
      }
    } catch {
      setNote("That didn’t finish. Try again in a moment.");
    } finally {
      setRerunning(false);
    }
  };

  const folderNames = [...new Set(folders.map((folder) => folder.name))];

  const groups = [];
  for (const name of folderNames) {
    const items = rules.filter((rule) => rule.target_folder === name);
    if (items.length) groups.push({ name, items });
  }
  for (const rule of rules) {
    if (folderNames.includes(rule.target_folder)) continue;
    let group = groups.find((entry) => entry.name === rule.target_folder);
    if (!group) {
      group = { name: rule.target_folder, items: [] };
      groups.push(group);
    }
    group.items.push(rule);
  }

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="font-display text-[42px] leading-none tracking-tight md:text-[52px]">Rules</h1>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
        A rule always wins — anything it doesn’t claim is sorted by Triage’s own reading.
      </p>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border/70 bg-card px-6 py-5">
        <div>
          <p className="text-sm font-medium">Re-run the automation</p>
          <p className="mt-1 max-w-md text-[13px] leading-relaxed text-muted-foreground">
            Once you’ve set new rules, re-read every message Triage has scanned and sort the whole
            account again.
          </p>
          {note ? <p className="mt-2 text-xs text-[#3F5B4A]">{note}</p> : null}
        </div>
        <button
          type="button"
          onClick={rerun}
          disabled={rerunning}
          className="inline-flex items-center gap-2 rounded-full bg-foreground px-4 py-2.5 text-xs text-background transition-opacity hover:opacity-85 disabled:opacity-50"
        >
          <RefreshCw
            className={cn("h-3.5 w-3.5", rerunning && "animate-spin")}
            strokeWidth={2}
          />
          {rerunning ? "Re-running" : "Re-run automation"}
        </button>
      </div>

      <section className="mt-12">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-[26px] leading-none">Your rules</h2>
          <span className="font-mono text-[11px] text-muted-foreground">
            {rules.filter((rule) => rule.enabled).length} active
          </span>
        </div>

        {groups.length === 0 ? (
          <p className="mt-6 border-y border-border/60 py-10 text-center text-[13px] text-muted-foreground">
            No rules yet — add one below.
          </p>
        ) : null}

        {groups.map((group) => (
          <div key={group.name} className="mt-7">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-sm font-medium tracking-tight">{group.name}</h3>
              <span className="font-mono text-[11px] text-muted-foreground">
                {group.items.length}
              </span>
            </div>
            <ul className="mt-2 divide-y divide-border/60 border-y border-border/60">
              {group.items.map((rule) => (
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
                    <p className="truncate text-[13px]">
                      When a message mentions “{rule.match_value}”
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {rule.matched_count || 0} filed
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
            </ul>
          </div>
        ))}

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
            {folderNames.map((name) => (
              <option key={name} value={name}>
                {name}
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