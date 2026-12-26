import assert from "node:assert/strict";
import test from "node:test";
import {
  createOAuthAccessTokenSession,
  getFreshAccessToken,
  withOAuthApiRetry,
} from "../src/lib/oauth-refresh.js";

const NOW = Date.parse("2026-07-01T00:00:00.000Z");

function currentRecord(overrides = {}) {
  return {
    access_token: "current-access",
    refresh_token: "current-refresh",
    expires_at: "2099-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function options(refresh, save = async () => {}) {
  return { provider: "Google", refresh, save, now: () => NOW };
}

test("a valid access token is reused without refreshing", async () => {
  let refreshCount = 0;
  const token = await getFreshAccessToken(currentRecord(), options(async () => {
    refreshCount += 1;
    return { access_token: "unexpected" };
  }));

  assert.equal(token, "current-access");
  assert.equal(refreshCount, 0);
});

test("expired access tokens refresh silently and retain an unrotated refresh token", async () => {
  let saved;
  const token = await getFreshAccessToken(currentRecord({ expires_at: "2020-01-01T00:00:00.000Z" }), options(
    async () => ({ access_token: "new-access", expires_in: 3600 }),
    async (value) => { saved = value; }
  ));

  assert.equal(token, "new-access");
  assert.equal(saved.refresh_token, "current-refresh");
  assert.equal(saved.access_token, "new-access");
});

test("rotated refresh credentials are passed to persistence", async () => {
  let saved;
  await getFreshAccessToken(currentRecord({ expires_at: "2020-01-01T00:00:00.000Z" }), options(
    async () => ({ access_token: "new-access", refresh_token: "rotated-refresh", expires_in: 3600 }),
    async (value) => { saved = value; }
  ));

  assert.equal(saved.refresh_token, "rotated-refresh");
});

test("invalid refresh grants require reconnection", async () => {
  await assert.rejects(
    getFreshAccessToken(currentRecord({ expires_at: "2020-01-01T00:00:00.000Z" }), options(async () => {
      throw Object.assign(new Error("invalid grant"), { code: "invalid_grant", status: 400 });
    })),
    (error) => error.connectionStatus === "reconnect_required"
  );
});

test("an expired access token without a refresh credential requires reconnection", async () => {
  await assert.rejects(
    getFreshAccessToken(currentRecord({ refresh_token: "", expires_at: "2020-01-01T00:00:00.000Z" }), options(async () => null)),
    (error) => error.connectionStatus === "reconnect_required"
  );
});

test("network, throttling, and provider server failures remain retryable", async () => {
  const failures = [new TypeError("network unavailable"), Object.assign(new Error("limited"), { status: 429 }), Object.assign(new Error("offline"), { status: 503 })];
  for (const failure of failures) {
    await assert.rejects(
      getFreshAccessToken(currentRecord({ expires_at: "2020-01-01T00:00:00.000Z" }), options(async () => { throw failure; })),
      (error) => error.connectionStatus === "temporarily_unavailable"
    );
  }
});

test("provider 401 refreshes once, retries with the new token, and saves rotation", async () => {
  let saved;
  const session = await createOAuthAccessTokenSession(currentRecord(), options(
    async () => ({ access_token: "refreshed-access", refresh_token: "rotated-refresh", expires_in: 3600 }),
    async (value) => { saved = value; }
  ));
  const requests = [];
  assert.equal(JSON.stringify(session).includes("current-access"), false);

  const result = await withOAuthApiRetry(session, async (token) => {
    requests.push(token);
    if (token === "current-access") throw Object.assign(new Error("unauthorized"), { status: 401 });
    return "ok";
  });

  assert.equal(result, "ok");
  assert.deepEqual(requests, ["current-access", "refreshed-access"]);
  assert.equal(saved.refresh_token, "rotated-refresh");
});

test("a persistent provider 401 after refresh requires reconnection", async () => {
  let requests = 0;
  const session = await createOAuthAccessTokenSession(currentRecord(), options(
    async () => ({ access_token: "refreshed-access", expires_in: 3600 })
  ));

  await assert.rejects(
    withOAuthApiRetry(session, async () => {
      requests += 1;
      throw Object.assign(new Error("unauthorized"), { status: 401 });
    }),
    (error) => error.connectionStatus === "reconnect_required"
  );
  assert.equal(requests, 2);
});

test("non-auth provider failures do not refresh and remain retryable", async () => {
  let refreshCount = 0;
  const session = await createOAuthAccessTokenSession(currentRecord(), options(async () => {
    refreshCount += 1;
    return { access_token: "unexpected" };
  }));

  await assert.rejects(
    withOAuthApiRetry(session, async () => { throw Object.assign(new Error("provider busy"), { status: 503 }); }),
    (error) => error.connectionStatus === "temporarily_unavailable"
  );
  assert.equal(refreshCount, 0);
});