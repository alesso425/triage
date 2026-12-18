export const CALENDAR_OAUTH_CONFIG = {
  google: {
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    scopes: [
      "https://www.googleapis.com/auth/calendar.events",
      "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
    ],
    authParams: {
      access_type: "offline",
      include_granted_scopes: "false",
      prompt: "consent",
    },
  },
  outlook: {
    authorizeUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    tokenUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    scopes: ["offline_access", "Calendars.ReadWrite"],
    authParams: { prompt: "select_account", response_mode: "query" },
  },
};

export function calendarAuthorizationUrl(provider, { clientId, redirectUri, state }) {
  const config = CALENDAR_OAUTH_CONFIG[provider];
  if (!config || !clientId) return null;
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: config.scopes.join(" "),
    state,
    ...config.authParams,
  });
  return `${config.authorizeUrl}?${params.toString()}`;
}