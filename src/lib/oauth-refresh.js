export async function getFreshAccessToken(record, { provider, refresh, save, now = Date.now }) {
  const expiresAt = new Date(record.expires_at || 0).getTime();
  if (record.access_token && expiresAt > now() + 60 * 1000) return record.access_token;

  if (!record.refresh_token) {
    throw new Error(`${provider} access expired. Reconnect this mailbox to continue syncing.`);
  }

  let tokens;
  try {
    tokens = await refresh(record.refresh_token);
  } catch (error) {
    if (error?.code === "invalid_grant") {
      throw new Error(`${provider} authorization expired. Reconnect this mailbox to continue syncing.`);
    }
    throw new Error(`${provider} token refresh failed: ${error?.message || "unknown provider error"}`);
  }

  if (!tokens?.access_token) {
    throw new Error(`${provider} token refresh did not return an access token.`);
  }

  await save(tokens);
  return tokens.access_token;
}
