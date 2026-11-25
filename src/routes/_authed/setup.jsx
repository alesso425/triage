import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import AccountFolderPicker from "@/components/setup/AccountFolderPicker";
import { completeSetup, getSetupState } from "@/lib/server-fns";

export const Route = createFileRoute("/_authed/setup")({
  component: SetupPage,
  head: () => ({ meta: [{ title: "Set up filing — Triage" }] }),
});

function SetupPage() {
  const navigate = useNavigate();
  const [state, setState] = useState(null);
  const [draft, setDraft] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getSetupState().then((data) => {
      setState(data);
      const initial = {};
      for (const account of data.accounts) {
        const chosen = new Set(account.chosen.map((name) => name.toLowerCase()));
        initial[account.source] = {
          existing: account.existing
            .filter((folder) => chosen.has(folder.name.toLowerCase()))
            .map((folder) => folder.id),
          newFolders: data.complete
            ? account.chosen.filter(
                (name) =>
                  !account.existing.some(
                    (folder) => folder.name.toLowerCase() === name.toLowerCase()
                  )
              )
            : account.suggestions.slice(0, 4),
        };
      }
      setDraft(initial);
    });
  }, []);

  const total = Object.values(draft).reduce(
    (sum, value) => sum + value.existing.length + value.newFolders.length,
    0
  );

  const finish = async () => {
    setSaving(true);
    try {
      await completeSetup({
        data: {
          accounts: Object.entries(draft).map(([source, value]) => ({
            source,
            existing: value.existing,
            newFolders: value.newFolders,
          })),
        },
      });
      navigate({ to: "/", replace: true });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl">
      <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Before we start</p>
      <h1 className="mt-3 font-display text-[40px] leading-[1.03] tracking-tight md:text-[52px]">
        Where should your mail live?
      </h1>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
        Triage reads each message and files it itself. Pick the folders it may use in each mailbox —
        the ones already there, new ones it should create, or both.
      </p>

      {state && state.accounts.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-[#B4512F]/25 bg-[#B4512F]/[0.04] px-6 py-5">
          <p className="text-sm font-medium">No mailbox is linked yet</p>
          <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
            Approve the Microsoft or Google connection in your Base44 chat, then come back to this
            screen.
          </p>
        </div>
      ) : null}

      {state?.accounts.map((account) => (
        <AccountFolderPicker
          key={account.source}
          account={account}
          value={draft[account.source] || { existing: [], newFolders: [] }}
          onChange={(next) => setDraft((prev) => ({ ...prev, [account.source]: next }))}
        />
      ))}

      {state && state.accounts.length > 0 ? (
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
      ) : null}
    </div>
  );
}