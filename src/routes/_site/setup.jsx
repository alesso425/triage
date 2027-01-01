import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import AccountFolderPicker from "@/components/setup/AccountFolderPicker";
import MailboxOptions from "@/components/setup/MailboxOptions";
import BedtimeCard from "@/components/automation/BedtimeCard";
import MorningCard from "@/components/automation/MorningCard";
import ReminderPreferencesCard from "@/components/automation/ReminderPreferencesCard";
import PushNotificationsCard from "@/components/notifications/PushNotificationsCard";
import FolderEmailAlerts from "@/components/notifications/FolderEmailAlerts";
import CalendarProviderChoice from "@/components/setup/CalendarProviderChoice";
import { completeSetup, getSetupState } from "@/lib/server-fns";
import { forgetStartTarget } from "@/lib/start-target-cache";

const CALENDAR_AUTH_ERRORS = [
  "provider",
  "not_configured",
  "expired",
  "cancelled",
  "invalid_response",
  "authorization_failed",
  "no_calendars",
];

export const Route = createFileRoute("/_site/setup")({
  validateSearch: (search) => ({
    calendar_connected: search.calendar_connected === "1",
    calendar_error: CALENDAR_AUTH_ERRORS.includes(search.calendar_error) ? search.calendar_error : "",
  }),
  component: SetupPage,
  head: () => ({ meta: [{ title: "Settings — Triage" }] }),
});

function SetupPage() {
  const navigate = useNavigate();
  const authorizationStatus = Route.useSearch();
  const [state, setState] = useState(null);
  const [draft, setDraft] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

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
  const hasMailboxes = Boolean(state?.accounts?.length);
  const mailboxesReady = Boolean(state?.accounts?.every((account) => account.connectionStatus === "connected"));
  const configured = Boolean(state?.complete && hasMailboxes);

  const finish = async () => {
    setSaving(true);
    setError("");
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
      // Setup just changed, so the page frame's saved answer is no longer valid.
      forgetStartTarget();
      if (configured) await reload();
      else navigate({ to: "/", replace: true });
    } catch (problem) {
      setError(problem?.message || "Couldn’t finish setup. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl">
      <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
        {configured ? "Triage settings" : "Welcome to Triage"}
      </p>
      <h1 className="mt-3 font-display text-[40px] leading-[1.03] tracking-tight md:text-[52px]">
        {configured
          ? "Make Triage work your way."
          : hasMailboxes
            ? "Where should your mail live?"
            : "Connect a mailbox to get started."}
      </h1>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
        {configured
          ? "Choose the folders Triage can use first. Your email alerts, check-in schedule and device notifications are below."
          : hasMailboxes
            ? "Choose filing folders to finish setting up this mailbox."
            : "Setup is the starting point for Triage. Connect a mailbox, then choose where its mail should go."}
      </p>

      <section className="mt-10">
        <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
          Mailbox & filing
        </p>
        <h2 className="mt-2 font-display text-[28px] leading-none">Choose where mail goes</h2>
        <p className="mt-2 max-w-xl text-[13px] leading-relaxed text-muted-foreground">
          Triage files routine messages into folders you select. Sender rules and their detailed
          conditions stay in the Rules tab.
        </p>
      </section>
      <MailboxOptions
        accounts={state?.accounts || []}
        allowRestore={Boolean(state && !state.accounts.length)}
        onChanged={reload}
      />

      {state?.accounts.map((account) => (
        <div key={account.source} id={`mailbox-${account.source}`} className="scroll-mt-8">
          <AccountFolderPicker
            account={account}
            value={draft[account.source] || { existing: [], newFolders: [] }}
            disabled={account.connectionStatus !== "connected"}
            onChange={(next) => setDraft((prev) => ({ ...prev, [account.source]: next }))}
          />
        </div>
      ))}

      {state && state.accounts.length > 0 ? (
        <div className="mt-12 flex flex-wrap items-center gap-4 border-t border-border/60 pt-6">
          <button
            type="button"
            onClick={finish}
            disabled={saving || total === 0 || !mailboxesReady}
            className="inline-flex h-11 items-center justify-center rounded-full bg-foreground px-6 text-sm text-background transition-opacity hover:opacity-85 disabled:opacity-40"
          >
            {saving
              ? "Saving"
              : configured
                ? `Save ${total} folder${total === 1 ? "" : "s"}`
                : `Start filing with ${total} folders`}
          </button>
          <p className="text-[12px] text-muted-foreground">
            You can revisit mailbox and folder choices here any time.
          </p>
        </div>
      ) : null}
      {state ? <CalendarProviderChoice value={state.calendarProvider} authorizationStatus={authorizationStatus} /> : null}
      {configured ? (
        <section className="mt-14 border-t border-border/60 pt-8">
          <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Email alerts
          </p>
          <h2 className="mt-2 font-display text-[28px] leading-none">Choose what deserves a ping</h2>
          <FolderEmailAlerts />
        </section>
      ) : null}
      {configured ? (
        <section className="mt-14 border-t border-border/60 pt-8">
          <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Notifications
          </p>
          <h2 className="mt-2 font-display text-[28px] leading-none">Triage check-ins</h2>
          <p className="mt-2 max-w-xl text-[13px] leading-relaxed text-muted-foreground">
            Choose when Triage checks in. These reminders summarize replies and important mail;
            they don’t send an alert for every email.
          </p>
          <div className="mt-5 grid gap-3 lg:grid-cols-2">
            <MorningCard />
            <BedtimeCard />
          </div>
          <ReminderPreferencesCard />
          <PushNotificationsCard />
        </section>
      ) : null}
      {error ? (
        <p role="alert" className="mt-4 text-sm leading-relaxed text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}