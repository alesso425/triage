import { secrets } from "base44:runtime";
import {
  recoveryAuthorizationUrl,
  workspaceForOAuthSubject,
} from "@/lib/oauth-recovery";

const TOKEN_URLS = {
  gmail: "https://oauth2.googleapis.com/token",
  outlook: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
};

const CLIENT_SECRET_NAMES = {
  gmail: ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"],
  outlook: ["MICROSOFT_OAUTH_CLIENT_ID", "MICROSOFT_OAUTH_CLIENT_SECRET"],
};

function credentials(provider) {
  const [idName, secretName] = CLIENT_SECRET_NAMES[provider] || [];
  return idName
    ? { clientId: secrets.get(idName), clientSecret: secrets.get(secretName) }
    : null;
}

export function isRecoveryOAuthConfigured(provider) {
  const client = credentials(provider);
  return Boolean(client?.clientId && client.clientSecret);
}

export function recoveryAuthorizeUrl(provider, redirectUri, state) {
  const client = credentials(provider);
  if (!client?.clientId || !client.clientSecret) return null;
  return recoveryAuthorizationUrl(provider, {
    clientId: client.clientId,
    redirectUri,
    state,
  });
}

async function tokenRequest(provider, body) {
  const client = credentials(provider);
  const response = await fetch(TOKEN_URLS[provider], {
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
    throw new Error("Workspace recovery authorization failed.");
  }
  return data;
}

export function exchangeRecoveryCode(provider, code, redirectUri) {
  return tokenRequest(provider, {
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
  });
}

export async function findWorkspaceForRecovery(base44, provider, subject) {
  if (typeof subject !== "string" || !subject.trim()) return null;
  const entity = base44.asServiceRole.entities.MailOAuthToken;
  const page = await entity.filter(
    { provider, account_subject: subject.trim() },
    { limit: 2 }
  );
  const records = Array.isArray(page) ? page : page?.items || [];
  return workspaceForOAuthSubject(records, provider, subject);
}