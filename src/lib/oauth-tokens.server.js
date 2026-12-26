import { secrets } from "base44:runtime";
import { createOAuthAccessTokenSession } from "@/lib/oauth-refresh";

// Every visitor signs in with their own Google or Microsoft account against the
// app owner's OAuth client, and the tokens are stored against that visitor
// alone. Nothing here ever uses a shared mailbox connection.
const PROVIDERS = {
  gmail: {
    label: "Gmail",
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    scopes: [
      "openid",
      "https://www.googleapis.com/auth/gmail.modify",
      "https://www.googleapis.com/auth/gmail.send",
      "https://www.googleapis.com/auth/gmail.settings.basic",
      "email",
    ],
    clientId: () => secrets.get("GOOGLE_OAUTH_CLIENT_ID"),
    clientSecret: () => secrets.get("GOOGLE_OAUTH_CLIENT_SECRET"),
    authParams: {
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "true",
    },
  },
  outlook: {
    label: "Outlook",
    authorizeUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    tokenUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    scopes: [
      "offline_access",
      "openid",
      "email",
      "User.Read",
      "Mail.Read",
      "Mail.ReadWrite",
      "MailboxSettings.ReadWrite",
      "Mail.Send",
    ],
    clientId: () => secrets.get("MICROSOFT_OAUTH_CLIENT_ID"),
    clientSecret: () => secrets.get("MICROSOFT_OAUTH_CLIENT_SECRET"),
    authParams: { response_mode: "query", prompt: "select_account" },
  },
};

export const PROVIDER_LABELS = { gmail: "Gmail", outlook: "Outlook" };

export function isProvider(provider) {
  return Object.prototype.hasOwnProperty.call(PROVIDERS, provider);
}

// True once the app owner's own OAuth client for that provider is in place.
export function isConfigured(provider) {
  const config = PROVIDERS[provider];
  return Boolean(config?.clientId() && config.clientSecret());
}

export function redirectUriFor(origin, provider) {
  return `${String(origin).replace(/\/+$/, "")}/api/oauth/${provider}/callback`;
}

// The consent screen a visitor is sent to, built from the app owner's own OAuth
// client. Null when that client isn't configured yet.
export function authorizeUrl(provider, redirectUri, state) {
  const config = PROVIDERS[provider];
  if (!config) return null;
  const clientId = config.clientId();
  if (!clientId || !config.clientSecret()) return null;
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

async function tokenRequest(provider, body) {
  const config = PROVIDERS[provider];
  const res = await fetch(config.tokenUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: new URLSearchParams({
      client_id: config.clientId(),
      client_secret: config.clientSecret(),
      ...body,
    }).toString(),
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok || !data?.access_token) {
    const detail = data?.error_description || data?.error || text.slice(0, 160);
    const error = new Error(`${config.label} sign-in failed: ${detail || res.status}`);
    error.code = data?.error || "";
    error.status = res.status;
    throw error;
  }
  return data;
}

export function exchangeCode(provider, code, redirectUri) {
  return tokenRequest(provider, {
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
  });
}

function refreshTokens(provider, refreshToken) {
  return tokenRequest(provider, {
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });
}

function expiryFrom(tokens) {
  return new Date(Date.now() + (Number(tokens.expires_in) || 3600) * 1000).toISOString();
}

async function findToken(base44, provider) {
  const page = await base44.asServiceRole.entities.MailOAuthToken.filter(
    { provider },
    { limit: 1 }
  );
  return page?.items?.[0] || null;
}

// One visitor's tokens for one provider, replaced on a new sign-in. The record
// carries the visitor id, so two people never share a mailbox.
export async function saveConnection(base44, provider, tokens, email, subject) {
  const existing = await findToken(base44, provider);
  const data = {
    provider,
    account_email: email || existing?.account_email || "",
    account_subject: subject || existing?.account_subject || "",
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token || existing?.refresh_token || "",
    scope: tokens.scope || existing?.scope || "",
    expires_at: expiryFrom(tokens),
  };
  return existing
    ? base44.asServiceRole.entities.MailOAuthToken.update(existing.id, data)
    : base44.asServiceRole.entities.MailOAuthToken.create(data);
}

export async function clearConnection(base44, provider) {
  await base44.asServiceRole.entities.MailOAuthToken.deleteMany({ provider });
}

export async function connectedAccountEmail(base44, provider) {
  const record = await findToken(base44, provider);
  return record?.account_email || "";
}

// A visitor token session renews expired access and retries one provider 401.
export async function visitorAccessTokenSession(base44, provider) {
  if (!isProvider(provider)) return null;
  const record = await findToken(base44, provider);
  if (!record) return null;

  return createOAuthAccessTokenSession(record, {
    provider: PROVIDERS[provider].label,
    refresh: (refreshToken) => refreshTokens(provider, refreshToken),
    save: (refreshed) => base44.asServiceRole.entities.MailOAuthToken.update(record.id, {
      access_token: refreshed.access_token,
      refresh_token: refreshed.refresh_token || record.refresh_token,
      scope: refreshed.scope || record.scope || "",
      expires_at: expiryFrom(refreshed),
    }),
  });
}

// A live access token for this visitor, renewed when it has expired.
export async function visitorAccessToken(base44, provider) {
  const session = await visitorAccessTokenSession(base44, provider);
  return session?.accessToken || null;
}