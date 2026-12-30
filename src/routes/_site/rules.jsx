import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Plus, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { deleteRule, getFolders, installNativeRule, saveRule, toggleRule } from "@/lib/server-fns";

export const Route = createFileRoute("/_site/rules")({
  component: RulesPage,
  head: () => ({ meta: [{ title: "Rules — Triage" }] }),
});

function RulesPage() {
  const [folders, setFolders] = useState([]);
  const [rules, setRules] = useState([]);
  const [mailbox, setMailbox] = useState(null);
  const [matchValue, setMatchValue] = useState("");
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [installing, setInstalling] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const data = await getFolders();
    setMailbox(data.mailbox);
    setFolders(data.focusedFolders || data.folders.filter((folder) => folder.source === data.mailbox.source));
    setRules(data.rules);
    setTarget((current) => current || data.focusedFolders?.[0]?.name || "");
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const addRule = async () => {
    if (!matchValue.trim() || !target) return;
    setBusy(true);
    setError("");
    try {
      await saveRule({ data: { match_value: matchValue.trim(), target_folder: target } });
      setMatchValue("");
      await load();
    } catch (problem) {
      setError(problem?.message || "Couldn’t save this rule.");
    } finally {
      setBusy(false);
    }
  };

  const flip = async (rule) => {
    setRules((prev) =>
      prev.map((item) => (item.id === rule.id ? { ...item, enabled: !item.enabled } : item))
    );
    setError("");
    try {
      await toggleRule({ data: { id: rule.id, enabled: !rule.enabled } });
    } catch (problem) {
      setError(problem?.message || "Couldn’t update this rule.");
      await load();
    }
  };

  const remove = async (rule) => {
    setRules((prev) => prev.filter((item) => item.id !== rule.id));
    setError("");
    try {
      await deleteRule({ data: { id: rule.id } });
    } catch (problem) {
      setError(problem?.message || "Couldn’t delete this rule.");
      await load();
    }
  };

  const install = async (rule) => {
    setInstalling(rule.id);
    setError("");
    try {
      await installNativeRule({ data: { id: rule.id } });
      await load();
    } catch (problem) {
      setError(problem?.message || "Couldn’t install this native rule.");
    } finally {
      setInstalling("");
    }
  };

  const folderNames = [...new Set(folders.map((folder) => folder.name))];
  const nativeRulesSupported = Boolean(mailbox && !mailbox.source.startsWith("imap:"));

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
        New rules are installed in the selected mailbox’s native rule system and move matching
        incoming mail into the chosen folder. When more than one rule matches a message, the
        newest rule wins.
      </p>
      {mailbox ? (
        <p className="mt-2 text-xs text-muted-foreground">
          {nativeRulesSupported
            ? `Rules apply to ${mailbox.label}${mailbox.email ? ` (${mailbox.email})` : ""} only.`
            : `${mailbox.label} uses IMAP, which has no standard native-rules API. Create rules in the provider’s own mail interface.`}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 text-xs leading-relaxed text-destructive">
          {error}
        </p>
      ) : null}

      <section className="mt-8">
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
                    <p className="mt-0.5 text-[10px] text-muted-foreground">
                      {rule.native_rule_ids?.length && rule.enabled
                        ? "Native rule active"
                        : rule.native_managed
                          ? "Native rule disabled"
                          : nativeRulesSupported
                            ? "Triage-only legacy rule"
                            : "Triage-only rule — this IMAP server has no standard native-rules API"}
                    </p>
                  </div>
                  {!rule.native_managed && nativeRulesSupported ? (
                    <button
                      type="button"
                      onClick={() => install(rule)}
                      disabled={installing === rule.id}
                      className="shrink-0 rounded-full border border-border/70 px-2.5 py-1.5 text-[10px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground disabled:opacity-50"
                    >
                      {installing === rule.id ? "Installing" : "Install native"}
                    </button>
                  ) : null}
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
            disabled={busy || !nativeRulesSupported || !matchValue.trim() || !target}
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