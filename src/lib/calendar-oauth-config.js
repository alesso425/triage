export const CALENDAR_OAUTH_CONFIG = {
  google: {
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    scopes: [
      "https://www.googleapis.com/auth/calendar.events",
      "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
      "https://www.googleapis.com/auth/contacts",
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
    scopes: ["offline_access", "Calendars.ReadWrite", "Contacts.ReadWrite"],
    authParams: { prompt: "select_account", response_mode: "query" },
  },
};

export function missingCalendarPermissions(provider, grantedScope, permissionsConfirmed = false) {
  if (permissionsConfirmed) return [];
  const config = CALENDAR_OAUTH_CONFIG[provider];
  if (!config) return [];

  const granted = new Set(String(grantedScope || "").split(/\s+/).filter(Boolean));
  return config.scopes.filter((scope) => scope !== "offline_access" && !granted.has(scope));
}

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