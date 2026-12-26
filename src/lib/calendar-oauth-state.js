const CONTINUATIONS = new Set(["setup", "calendar"]);
const OAUTH_ERRORS = new Set([
  "provider",
  "not_configured",
  "expired",
  "cancelled",
  "invalid_response",
  "authorization_failed",
  "no_calendars",
]);

export function readCalendarOAuthContinuation(value) {
  if (value == null) return "calendar";
  return CONTINUATIONS.has(value) ? value : null;
}

export function createCalendarOAuthStateCookie(state, continuation) {
  if (typeof state !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(state)) return null;
  if (!CONTINUATIONS.has(continuation)) return null;
  return `${state}:${continuation}`;
}

export function parseCalendarOAuthStateCookie(value) {
  if (typeof value !== "string") return null;
  const [state, continuation, ...extra] = value.split(":");
  if (extra.length || !createCalendarOAuthStateCookie(state, continuation)) return null;
  return { state, continuation };
}

export function calendarOAuthReturnUrl(requestUrl, continuation, { connected = false, error = "" } = {}) {
  if (!CONTINUATIONS.has(continuation)) throw new Error("Unsupported calendar OAuth continuation.");
  if (error && !OAUTH_ERRORS.has(error)) throw new Error("Unsupported calendar OAuth error.");

  const destination = new URL(continuation === "setup" ? "/setup" : "/calendar", new URL(requestUrl).origin);
  if (connected) destination.searchParams.set("calendar_connected", "1");
  if (error) destination.searchParams.set("calendar_error", error);
  return destination.toString();
}

export function shouldStartCalendarOAuth(provider, connected, permissionsRequired = false, reauthorize = false) {
  return (provider === "google" || provider === "outlook")
    && (!connected || permissionsRequired || reauthorize);
}