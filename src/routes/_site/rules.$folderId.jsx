import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Plus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import ListLayoutToggle from "@/components/layout/ListLayoutToggle";
import RuleRow from "@/components/rules/RuleRow";
import useListLayout from "@/hooks/use-list-layout";
import { deleteRule, getFolders, installNativeRule, saveRule, toggleRule } from "@/lib/server-fns";

export const Route = createFileRoute("/_site/rules/$folderId")({
  component: FolderRulesPage,
  head: () => ({ meta: [{ title: "Folder rules — Triage" }] }),
});

function FolderRulesPage() {
  const { folderId } = Route.useParams();
  const [layout, setLayout] = useListLayout("folder-rules");
  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [matchValue, setMatchValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [installing, setInstalling] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(
    () =>
      getFolders().then((data) => {
        setState(data);
        return data;
      }),
    []
  );

  useEffect(() => {
    let active = true;
    load()
      .catch((problem) => {
        if (active) setError(problem?.message || "Rules couldn’t be read.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [load]);

  const folder = (state?.focusedFolders ?? []).find((item) => item.id === folderId) || null;
  const nativeRulesSupported = Boolean(state?.mailbox && !state.mailbox.source.startsWith("imap:"));
  const rules = folder
    ? (state?.rules ?? []).filter((rule) => rule.target_folder === folder.name)
    : [];

  const addRule = async () => {
    if (!matchValue.trim() || !folder) return;
    setBusy(true);
    setError("");
    try {
      await saveRule({ data: { match_value: matchValue.trim(), target_folder: folder.name } });
      setMatchValue("");
      await load();
    } catch (problem) {
      setError(problem?.message || "Couldn’t save this rule.");
    } finally {
      setBusy(false);
    }
  };

  const flip = async (rule) => {
    setState((prev) => ({
      ...prev,
      rules: (prev.rules ?? []).map((item) =>
        item.id === rule.id ? { ...item, enabled: !item.enabled } : item
      ),
    }));
    setError("");
    try {
      await toggleRule({ data: { id: rule.id, enabled: !rule.enabled } });
    } catch (problem) {
      setError(problem?.message || "Couldn’t update this rule.");
      await load();
    }
  };

  const remove = async (rule) => {
    setState((prev) => ({
      ...prev,
      rules: (prev.rules ?? []).filter((item) => item.id !== rule.id),
    }));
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

  if (loading) {
    return <p className="text-sm text-muted-foreground">Opening rules…</p>;
  }

  if (!folder) {
    return (
      <div className="mx-auto max-w-4xl">
        <p className="text-sm text-muted-foreground">That folder no longer exists.</p>
        <Link to="/rules" className="mt-3 inline-block text-[12px] underline underline-offset-4">
          Back to rules
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl">
      <Link
        to="/rules"
        className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2} />
        All folders
      </Link>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-[42px] leading-none tracking-tight md:text-[52px]">
            {folder.name}
          </h1>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
            {rules.length === 0
              ? "No rules file mail into this folder yet."
              : `${rules.length} ${rules.length === 1 ? "rule" : "rules"} filing into this folder.`}
          </p>
        </div>
        {rules.length > 0 ? (
          <ListLayoutToggle layout={layout} onChange={setLayout} label={`${folder.name} rules`} />
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="mt-3 text-xs leading-relaxed text-destructive">
          {error}
        </p>
      ) : null}

      {rules.length > 0 ? (
        <ul
          className={cn(
            "mt-6",
            layout === "grid"
              ? "grid gap-3 sm:grid-cols-2"
              : "divide-y divide-border/60 border-y border-border/60"
          )}
        >
          {rules.map((rule) => (
            <RuleRow
              key={rule.id}
              rule={rule}
              layout={layout}
              installing={installing === rule.id}
              nativeRulesSupported={nativeRulesSupported}
              onToggle={flip}
              onDelete={remove}
              onInstall={install}
            />
          ))}
        </ul>
      ) : null}

      <div className="mt-8 flex flex-col gap-2 sm:flex-row">
        <Input
          value={matchValue}
          onChange={(event) => setMatchValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") addRule();
          }}
          placeholder={`Word, sender or domain that belongs in ${folder.name}`}
          aria-label={`Add a rule for ${folder.name}`}
          className="h-11 rounded-xl border-border/70 bg-card text-sm"
        />
        <button
          type="button"
          onClick={addRule}
          disabled={busy || !nativeRulesSupported || !matchValue.trim()}
          className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-foreground px-5 text-sm text-background transition-opacity hover:opacity-85 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" strokeWidth={2} />
          {busy ? "Adding" : "Add rule"}
        </button>
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
        {nativeRulesSupported
          ? "New rules are installed in the mailbox’s native rule system and also sort mail already in Triage."
          : "This IMAP server has no standard native-rules API, so rules can only be created in the provider’s own mail interface."}
      </p>
    </div>
  );
}