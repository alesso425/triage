import { secrets } from "base44:runtime";
import {
  CALENDAR_OAUTH_CONFIG,
  calendarAuthorizationUrl,
  missingCalendarPermissions,
} from "@/lib/calendar-oauth-config";
import { createOAuthAccessTokenSession } from "@/lib/oauth-refresh";

const CLIENT_SECRET_NAMES = {
  google: ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"],
  outlook: ["MICROSOFT_OAUTH_CLIENT_ID", "MICROSOFT_OAUTH_CLIENT_SECRET"],
};

const expiryFrom = (tokens) =>
  new Date(Date.now() + (Number(tokens.expires_in) || 3600) * 1000).toISOString();

function credentials(provider) {
  const [idName, secretName] = CLIENT_SECRET_NAMES[provider] || [];
  return idName
    ? { clientId: secrets.get(idName), clientSecret: secrets.get(secretName) }
    : null;
}

export function isCalendarOAuthConfigured(provider) {
  const client = credentials(provider);
  return Boolean(client?.clientId && client.clientSecret);
}

export function calendarAuthorizeUrl(provider, redirectUri, state) {
  const client = credentials(provider);
  if (!client?.clientId || !client.clientSecret) return null;
  return calendarAuthorizationUrl(provider, {
    clientId: client.clientId,
    redirectUri,
    state,
  });
}

export function calendarRedirectUriFor(origin, provider) {
  return `${String(origin).replace(/\/+$/, "")}/api/calendar/oauth/${provider}/callback`;
}

async function tokenRequest(provider, body) {
  const config = CALENDAR_OAUTH_CONFIG[provider];
  const client = credentials(provider);
  const response = await fetch(config.tokenUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: new URLSearchParams({
      client_id: client.clientId,
      client_secret: client.clientSecret,
      ...body,
    }).toString(),
  });
  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!response.ok || !data?.access_token) {
    const error = new Error("Calendar authorization failed. Please try again.");
    error.status = response.status;
    error.code = data?.error || "";
    throw error;
  }
  return data;
}

export function exchangeCalendarCode(provider, code, redirectUri) {
  return tokenRequest(provider, {
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
  });
}

async function findToken(base44, provider) {
  const result = await base44.asServiceRole.entities.CalendarOAuthToken.filter(
    { provider },
    { limit: 1 }
  );
  return result?.items?.[0] || null;
}

export async function hasCalendarConnection(base44, provider) {
  return Boolean(await findToken(base44, provider));
}

export async function calendarPermissionUpdateRequired(base44, provider) {
  const record = await findToken(base44, provider);
  if (!record) return false;
  return missingCalendarPermissions(provider, record.scope, record.permissions_confirmed).length > 0;
}

export async function saveCalendarConnection(base44, provider, tokens) {
  const existing = await findToken(base44, provider);
  const data = {
    provider,
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token || existing?.refresh_token || "",
    scope: tokens.scope || existing?.scope || "",
    permissions_confirmed: true,
    expires_at: expiryFrom(tokens),
  };
  return existing
    ? base44.asServiceRole.entities.CalendarOAuthToken.update(existing.id, data)
    : base44.asServiceRole.entities.CalendarOAuthToken.create(data);
}

export async function calendarAccessTokenSession(base44, provider) {
  if (!CALENDAR_OAUTH_CONFIG[provider]) return null;
  const record = await findToken(base44, provider);
  if (!record) return null;
  return createOAuthAccessTokenSession(record, {
    provider: `${provider === "google" ? "Google" : "Outlook"} Calendar`,
    refresh: (refreshToken) => tokenRequest(provider, {
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
    save: (tokens) => base44.asServiceRole.entities.CalendarOAuthToken.update(record.id, {
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token || record.refresh_token,
      scope: tokens.scope || record.scope || "",
      expires_at: expiryFrom(tokens),
    }),
  });
}

export async function calendarAccessToken(base44, provider) {
  const session = await calendarAccessTokenSession(base44, provider);
  return session?.accessToken || null;
}