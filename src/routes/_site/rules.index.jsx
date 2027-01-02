import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import FolderRuleCard from "@/components/rules/FolderRuleCard";
import { getFolders } from "@/lib/server-fns";

export const Route = createFileRoute("/_site/rules/")({
  component: RulesOverview,
  head: () => ({ meta: [{ title: "Rules — Triage" }] }),
});

function RulesOverview() {
  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(true);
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

  const folders = state?.focusedFolders ?? [];
  const rules = state?.rules ?? [];
  const active = rules.filter((rule) => rule.enabled).length;
  const nativeRulesSupported = Boolean(state?.mailbox && !state.mailbox.source.startsWith("imap:"));

  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex items-start justify-between gap-4">
        <h1 className="font-display text-[42px] leading-none tracking-tight md:text-[52px]">
          Rules
        </h1>
        <span className="mt-1.5 shrink-0 font-mono text-[11px] text-muted-foreground">
          {active} active
        </span>
      </div>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
        Pick a folder to see the rules that file mail into it, and add or remove them there. When
        more than one rule matches a message, the newest rule wins.
      </p>
      {state?.mailbox ? (
        <p className="mt-2 max-w-xl text-xs leading-relaxed text-muted-foreground">
          {nativeRulesSupported
            ? `Rules apply to ${state.mailbox.label}${state.mailbox.email ? ` (${state.mailbox.email})` : ""} only.`
            : `${state.mailbox.label} uses IMAP, which has no standard native-rules API. Create rules in the provider’s own mail interface.`}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 text-xs leading-relaxed text-destructive">
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className="mt-16 text-center text-sm text-muted-foreground">Reading your rules…</p>
      ) : null}

      {!loading && folders.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-border py-14 text-center">
          <p className="font-display text-2xl">No folders yet.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Choose the folders Triage can use, then rules can file mail into them.
          </p>
          <Link
            to="/setup"
            className="mt-4 inline-block text-[12px] underline decoration-border underline-offset-4"
          >
            Choose folders
          </Link>
        </div>
      ) : null}

      {folders.length > 0 ? (
        <ul className="mt-8 grid gap-3 sm:grid-cols-2">
          {folders.map((folder) => (
            <FolderRuleCard key={folder.id} folder={folder} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}