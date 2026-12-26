import { useEffect, useState } from "react";
import { CALENDAR_PROVIDER_OPTIONS } from "@/lib/calendar-provider";
import { shouldStartCalendarOAuth } from "@/lib/calendar-oauth-state";
import { getCalendarState, saveCalendarProvider } from "@/lib/server-fns";

const AUTH_ERROR_MESSAGES = {
  provider: "Your saved calendar choice changed. Save it again before connecting.",
  not_configured: "Calendar authorization is temporarily unavailable. Try again later.",
  expired: "The authorization session expired. Please retry.",
  cancelled: "Calendar authorization was cancelled. You can retry when you’re ready.",
  invalid_response: "The provider returned an incomplete authorization response. Please retry.",
  authorization_failed: "Calendar authorization could not be completed. Please retry.",
  no_calendars: "No calendars were available for this account. Check the provider account and retry.",
};

export default function CalendarProviderChoice({ value, authorizationStatus = {} }) {
  const [provider, setProvider] = useState(value || "");
  const [savedProvider, setSavedProvider] = useState(value || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [connectionState, setConnectionState] = useState(null);
  const [checkingConnection, setCheckingConnection] = useState(true);

  useEffect(() => {
    let active = true;
    getCalendarState()
      .then((state) => { if (active) setConnectionState(state); })
      .catch((problem) => {
        if (active) {
          setConnectionState({
            connectionStatus: "temporarily_unavailable",
            error: problem?.message || "Couldn’t verify calendar access. Try again.",
          });
        }
      })
      .finally(() => { if (active) setCheckingConnection(false); });
    return () => { active = false; };
  }, []);

  const checkConnection = async () => {
    setCheckingConnection(true);
    try {
      setConnectionState(await getCalendarState());
    } catch (problem) {
      setConnectionState({
        connectionStatus: "temporarily_unavailable",
        error: problem?.message || "Couldn’t verify calendar access. Try again.",
      });
    } finally {
      setCheckingConnection(false);
    }
  };

  const startAuthorization = (reauthorize = false) => {
    if (!shouldStartCalendarOAuth(savedProvider, false)) return;
    const retry = reauthorize ? "&reauthorize=1" : "";
    window.location.assign(`/api/calendar/oauth/${savedProvider}/start?continue=setup${retry}`);
  };

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      await saveCalendarProvider({ data: { provider } });
      setSavedProvider(provider);
      if (shouldStartCalendarOAuth(provider, false)) {
        window.location.assign(`/api/calendar/oauth/${provider}/start?continue=setup`);
      }
    } catch (problem) {
      setError(problem?.message || "Couldn’t save your calendar choice.");
    } finally {
      setSaving(false);
    }
  };

  const retryAuthorization = () => startAuthorization(connectionState?.connectionStatus === "reconnect_required");
  const showHealth = provider === savedProvider && shouldStartCalendarOAuth(savedProvider, false);
  const connectionStatus = showHealth ? connectionState?.connectionStatus : "";

  return (
    <section className="mt-12 border-t border-border/60 pt-8">
      <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Calendar</p>
      <h2 className="mt-2 font-display text-[28px] leading-none">Choose a calendar provider</h2>
      <p className="mt-2 max-w-xl text-[13px] leading-relaxed text-muted-foreground">
        Optional. Saving Google or Outlook starts calendar authorization, including contact access. This stays separate from mailbox access.
      </p>
      <fieldset disabled={saving} className="mt-5">
        <legend className="sr-only">Calendar provider</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {CALENDAR_PROVIDER_OPTIONS.map((option) => (
            <label key={option.value} className={`flex cursor-pointer gap-3 rounded-2xl border p-4 transition-colors ${provider === option.value ? "border-foreground bg-secondary/60" : "border-border/70 hover:bg-secondary/40"}`}>
              <input type="radio" name="calendar-provider" value={option.value} checked={provider === option.value} onChange={() => setProvider(option.value)} className="mt-1 accent-foreground" />
              <span><span className="block text-sm font-medium">{option.label}</span><span className="mt-1 block text-xs text-muted-foreground">{option.description}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <button type="button" onClick={save} disabled={!provider || provider === savedProvider || saving} className="mt-4 inline-flex h-10 items-center justify-center rounded-full bg-foreground px-5 text-sm text-background transition-opacity hover:opacity-85 disabled:opacity-40">
        {saving ? "Saving" : provider === savedProvider ? "Choice saved" : "Save calendar choice"}
      </button>
      {savedProvider === provider && provider ? <p role="status" className="mt-3 text-xs text-muted-foreground">Saved to your visitor setup.</p> : null}
      {savedProvider === provider && authorizationStatus.calendar_connected ? <p role="status" className="mt-3 text-xs text-muted-foreground">Calendar connected. You can manage events from the Calendar tab.</p> : null}
      {savedProvider === provider && authorizationStatus.calendar_error ? (
        <div className="mt-3 space-y-2">
          <p role="alert" className="text-sm text-destructive">{AUTH_ERROR_MESSAGES[authorizationStatus.calendar_error]}</p>
          {shouldStartCalendarOAuth(savedProvider, false) ? (
            <button type="button" onClick={retryAuthorization} className="inline-flex h-9 items-center rounded-full border border-border px-4 text-xs font-medium hover:bg-secondary">
              Retry calendar authorization
            </button>
          ) : null}
        </div>
      ) : null}
      {showHealth && connectionStatus ? (
        <div className="mt-3 space-y-2">
          {connectionStatus === "connected" ? <p role="status" className="text-xs text-muted-foreground">Calendar connected. Access renews silently while the provider keeps authorization valid.</p> : null}
          {connectionStatus === "not_connected" ? <p role="status" className="text-xs text-muted-foreground">Calendar is not connected yet.</p> : null}
          {connectionStatus === "reconnect_required" ? <p role="alert" className="text-xs text-destructive">The provider rejected this calendar authorization. Reconnect to restore access.</p> : null}
          {connectionStatus === "permissions_required" ? <p role="status" className="text-xs text-muted-foreground">Update calendar permissions once to enable provider contacts.</p> : null}
          {connectionStatus === "temporarily_unavailable" ? <p role="status" className="text-xs text-muted-foreground">{connectionState.error || "The calendar provider is temporarily unavailable. Your connection is retained."}</p> : null}
          {connectionStatus === "temporarily_unavailable" ? (
            <button type="button" disabled={checkingConnection} onClick={checkConnection} className="inline-flex h-9 items-center rounded-full border border-border px-4 text-xs font-medium disabled:opacity-50">
              {checkingConnection ? "Checking…" : "Retry calendar check"}
            </button>
          ) : null}
          {connectionStatus === "not_connected" || connectionStatus === "reconnect_required" || connectionStatus === "permissions_required" ? (
            <button type="button" onClick={() => retryAuthorization(connectionStatus === "reconnect_required")} className="inline-flex h-9 items-center rounded-full border border-border px-4 text-xs font-medium hover:bg-secondary">
              {connectionStatus === "reconnect_required" ? "Reconnect calendar" : connectionStatus === "permissions_required" ? "Update calendar permissions" : "Connect calendar"}
            </button>
          ) : null}
        </div>
      ) : null}
      {error ? <p role="alert" className="mt-3 text-sm text-destructive">{error}</p> : null}
    </section>
  );
}