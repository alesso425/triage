export class OAuthConnectionError extends Error {
  constructor(message, connectionStatus, { status, code, cause } = {}) {
    super(message, { cause });
    this.name = "OAuthConnectionError";
    this.connectionStatus = connectionStatus;
    if (Number.isFinite(status)) this.status = status;
    if (code) this.code = code;
  }
}

function authorizationLost(provider, error) {
  return new OAuthConnectionError(
    `${provider} authorization expired or was rejected. Reconnect this account to continue.`,
    "reconnect_required",
    { status: 401, code: error?.code, cause: error }
  );
}

function temporarilyUnavailable(provider, error) {
  return new OAuthConnectionError(
    `${provider} is temporarily unavailable. Try again.`,
    "temporarily_unavailable",
    { status: Number(error?.status), code: error?.code, cause: error }
  );
}

export function classifyOAuthProviderError(error, provider) {
  if (error?.connectionStatus) return error;
  const status = Number(error?.status);
  if (status === 401) return authorizationLost(provider, error);
  if (!Number.isFinite(status) || status === 429 || status >= 500) {
    return temporarilyUnavailable(provider, error);
  }
  return error;
}

function isInvalidGrant(error) {
  return String(error?.code || "").toLowerCase() === "invalid_grant";
}

async function refreshAccessToken(record, { provider, refresh, save }) {
  if (!record.refresh_token) throw authorizationLost(provider);

  let tokens;
  try {
    tokens = await refresh(record.refresh_token);
  } catch (error) {
    if (isInvalidGrant(error)) throw authorizationLost(provider, error);
    throw temporarilyUnavailable(provider, error);
  }

  if (!tokens?.access_token) throw temporarilyUnavailable(provider);

  const refreshed = {
    ...tokens,
    refresh_token: tokens.refresh_token || record.refresh_token,
  };
  await save(refreshed);
  Object.assign(record, {
    access_token: refreshed.access_token,
    refresh_token: refreshed.refresh_token,
  });
  return refreshed.access_token;
}

export async function getFreshAccessToken(record, { provider, refresh, save, now = Date.now }) {
  const expiresAt = new Date(record.expires_at || 0).getTime();
  if (record.access_token && expiresAt > now() + 60 * 1000) return record.access_token;
  return refreshAccessToken(record, { provider, refresh, save });
}

export async function createOAuthAccessTokenSession(record, options) {
  const currentRecord = { ...record };
  const save = async (tokens) => {
    await options.save(tokens);
    Object.assign(currentRecord, {
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
    });
  };
  let accessToken = await getFreshAccessToken(currentRecord, { ...options, save });
  let refreshInFlight = null;

  const refreshAfterUnauthorized = () => {
    if (!refreshInFlight) {
      refreshInFlight = refreshAccessToken(currentRecord, { ...options, save })
        .then((token) => {
          accessToken = token;
          return token;
        })
        .finally(() => { refreshInFlight = null; });
    }
    return refreshInFlight;
  };

  const session = {
    toString() {
      return accessToken;
    },
    [Symbol.toPrimitive]() {
      return accessToken;
    },
    async withRetry(operation) {
      const requestToken = accessToken;
      try {
        return await operation(requestToken);
      } catch (error) {
        if (Number(error?.status) !== 401) throw classifyOAuthProviderError(error, options.provider);

        const retryToken = accessToken === requestToken
          ? await refreshAfterUnauthorized()
          : accessToken;
        try {
          return await operation(retryToken);
        } catch (retryError) {
          if (Number(retryError?.status) === 401) {
            throw authorizationLost(options.provider, retryError);
          }
          throw classifyOAuthProviderError(retryError, options.provider);
        }
      }
    },
  };
  Object.defineProperty(session, "accessToken", { get: () => accessToken });
  return session;
}

export function withOAuthApiRetry(accessToken, operation) {
  if (typeof accessToken?.withRetry === "function") return accessToken.withRetry(operation);
  return operation(String(accessToken || ""));
}
