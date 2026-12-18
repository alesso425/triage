import { Link } from "@tanstack/react-router";
import CalendarEventForm from "@/components/calendar/CalendarEventForm";
import CalendarToolbar from "@/components/calendar/CalendarToolbar";
import CalendarView from "@/components/calendar/CalendarView";
import useCalendarData from "@/components/calendar/useCalendarData";

const PROVIDER_LABELS = { google: "Google Calendar", outlook: "Outlook Calendar" };
const OAUTH_ERRORS = {
  expired: "Calendar sign-in expired. Start the connection again.",
  cancelled: "Calendar sign-in was cancelled.",
  invalid_response: "The calendar provider did not return a valid sign-in response.",
  not_configured: "Calendar OAuth credentials are not configured for this app.",
  provider: "Your saved calendar choice changed. Start again from the selected provider.",
  no_calendars: "No calendars were returned for this account.",
  authorization_failed: "Couldn’t connect that calendar. Please try again.",
};

function SetupPrompt({ provider, configured }) {
  const label = PROVIDER_LABELS[provider];
  return (
    <section className="mt-8 rounded-3xl border border-border/70 bg-secondary/20 p-6 md:p-8">
      <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Calendar setup</p>
      <h2 className="mt-2 font-display text-2xl">{label ? `${label} is selected` : "Choose a calendar provider"}</h2>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
        {label
          ? configured ? "Connect this calendar to view and manage its events in Triage." : "This provider’s OAuth credentials need to be configured before it can connect."
          : "Choose Google Calendar or Outlook Calendar in Setup. Other providers are not connected yet."}
      </p>
      <Link to="/setup" className="mt-5 inline-flex h-10 items-center rounded-full bg-foreground px-5 text-sm text-background">Open Setup</Link>
    </section>
  );
}

function ConnectionNotice({ provider, configured, connected }) {
  if (!connected) {
    return (
      <section className="mt-8 rounded-3xl border border-border/70 p-6">
        <h2 className="font-display text-xl">Connect {PROVIDER_LABELS[provider]}</h2>
        <p className="mt-2 max-w-xl text-sm text-muted-foreground">Calendar permissions are separate from mailbox access. Triage requests only the calendar permissions needed to list and edit events.</p>
        {configured ? <a href={`/api/calendar/oauth/${provider}/start`} className="mt-5 inline-flex h-10 items-center rounded-full bg-foreground px-5 text-sm text-background">Connect calendar</a> : <Link to="/setup" className="mt-5 inline-flex h-10 items-center rounded-full border border-border px-5 text-sm">OAuth setup required</Link>}
      </section>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-secondary/40 px-4 py-3">
      <p className="text-xs text-muted-foreground">Connected to {PROVIDER_LABELS[provider]}. Calendar access can be renewed without changing mailbox access.</p>
      {configured ? <a href={`/api/calendar/oauth/${provider}/start`} className="text-xs font-medium text-foreground underline-offset-4 hover:underline">Reconnect</a> : <span className="text-xs text-muted-foreground">Reconnection is unavailable until OAuth is configured.</span>}
    </div>
  );
}

export default function CalendarPage({ search }) {
  const calendar = useCalendarData();
  const provider = calendar.connection?.provider;
  const supported = Boolean(PROVIDER_LABELS[provider]);

  if (calendar.connectionLoading || !calendar.date) {
    return <p className="py-10 text-sm text-muted-foreground">Loading calendar…</p>;
  }
  if (!supported || (!calendar.connection.configured && !calendar.connection.connected)) {
    return <div className="mx-auto max-w-3xl"><h1 className="font-display text-4xl">Calendar</h1><SetupPrompt provider={provider} configured={calendar.connection?.configured} /></div>;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Your schedule</p><h1 className="mt-2 font-display text-[40px] leading-none tracking-tight">Calendar</h1></div>
        <Link to="/setup" className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">Calendar choice in Setup</Link>
      </header>
      {search.connected ? <p role="status" className="rounded-xl bg-secondary/50 px-4 py-3 text-sm">{PROVIDER_LABELS[provider]} connected.</p> : null}
      {search.error ? <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{OAUTH_ERRORS[search.error]}</p> : null}
      <ConnectionNotice provider={provider} configured={calendar.connection.configured} connected={calendar.connection.connected} />
      {calendar.error && !calendar.draft ? <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{calendar.error}</p> : null}
      {calendar.connection.connected ? (
        calendar.loadingCalendars && !calendar.calendars.length
          ? <p className="py-6 text-sm text-muted-foreground">Loading calendars…</p>
          : !calendar.calendars.length
            ? <p className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">No calendars are available for this account.</p>
            : <>
              <CalendarToolbar
                date={calendar.date}
                view={calendar.view}
                timeZone={calendar.timeZone}
                calendars={calendar.calendars}
                calendarId={calendar.calendarId}
                writable={Boolean(calendar.selectedCalendar?.writable)}
                onViewChange={calendar.setView}
                onDateChange={calendar.changeDate}
                onCalendarChange={calendar.setCalendarId}
                onCreate={() => calendar.createDraft()}
                onRefresh={calendar.refresh}
              />
              {calendar.draft ? (
                <CalendarEventForm
                  key={calendar.draftKey}
                  event={calendar.draft.id ? calendar.draft : null}
                  initialDate={calendar.draft.initialDate}
                  timeZone={calendar.timeZone}
                  calendarName={calendar.selectedCalendar?.name || PROVIDER_LABELS[provider]}
                  busy={calendar.busy}
                  error={calendar.error}
                  readOnly={Boolean(calendar.draft.id && !calendar.selectedCalendar?.writable)}
                  onSave={calendar.saveEvent}
                  onDelete={calendar.removeEvent}
                  onCancel={calendar.closeDraft}
                />
              ) : null}
              <CalendarView
                view={calendar.view}
                date={calendar.date}
                todayKey={calendar.todayKey}
                events={calendar.events}
                timeZone={calendar.timeZone}
                loading={calendar.loadingEvents}
                onSelect={calendar.selectEvent}
                onCreate={calendar.createDraft}
              />
            </>
      ) : null}
    </div>
  );
}