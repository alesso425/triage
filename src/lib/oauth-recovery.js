export const RECOVERY_OAUTH_CONFIG = {
  gmail: {
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    scopes: ["openid", "email"],
    authParams: { prompt: "select_account" },
  },
  outlook: {
    authorizeUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    scopes: ["openid", "email", "User.Read"],
    authParams: { prompt: "select_account", response_mode: "query" },
  },
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function recoveryAuthorizationUrl(provider, { clientId, redirectUri, state } = {}) {
  const config = RECOVERY_OAUTH_CONFIG[provider];
  if (!config || !clientId || !redirectUri || !state) return null;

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

export function visitorCookieFromWorkspaceId(visitorId) {
  if (typeof visitorId !== "string") return null;
  const match = /^user:anonymous:([0-9a-f-]{36})$/i.exec(visitorId);
  return match && UUID_PATTERN.test(match[1]) ? match[1] : null;
}

export function workspaceForOAuthSubject(records, provider, subject) {
  const providerSubject = typeof subject === "string" ? subject.trim() : "";
  if (!providerSubject || !Array.isArray(records)) return null;

  const matches = records.filter((record) =>
    record?.provider === provider &&
    record.account_subject === providerSubject &&
    visitorCookieFromWorkspaceId(record.visitor_id)
  );
  return matches.length === 1 ? matches[0] : null;
}