import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import AccountFolderPicker from "@/components/setup/AccountFolderPicker";
import MailboxOptions from "@/components/setup/MailboxOptions";
import { completeSetup, getSetupState } from "@/lib/server-fns";

export const Route = createFileRoute("/_authed/setup")({
  component: SetupPage,
  head: () => ({ meta: [{ title: "Setup Triage" }] }),
});

function SetupPage() {
  const navigate = useNavigate();
  const [state, setState] = useState(null);
  const [draft, setDraft] = useState({});
  const [saving, setSaving] = useState(false);

  const apply = (data) => {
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
  };

  const reload = async () => apply(await getSetupState());

  useEffect(() => {
    getSetupState().then(apply);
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
      <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Setup Triage</p>
      <h1 className="mt-3 font-display text-[40px] leading-[1.03] tracking-tight md:text-[52px]">
        Where should your mail live?
      </h1>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
        Triage reads every message in the mailbox you link, files what it can judge routine, and
        holds back the rest for you. Pick the folders it may use — the ones already in your mailbox,
        new ones it should create, or both. Sender rules come after this, from the Rules tab.
      </p>

      <MailboxOptions accounts={state?.accounts || []} onChanged={reload} />

      {state?.accounts.map((account) => (
        <div key={account.source} id={`mailbox-${account.source}`} className="scroll-mt-8">
          <AccountFolderPicker
            account={account}
            value={draft[account.source] || { existing: [], newFolders: [] }}
            onChange={(next) => setDraft((prev) => ({ ...prev, [account.source]: next }))}
          />
        </div>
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
            You can change this any time from the Folders tab.
          </p>
        </div>
      ) : null}
    </div>
  );
}