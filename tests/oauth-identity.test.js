import test from "node:test";
import assert from "node:assert/strict";
import { getOAuthAccountIdentity } from "../src/lib/oauth-identity.server.js";

async function withFetch(response, run) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => response;
  try {
    await run();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test("Google identity requires a verified email and returns the stable OIDC subject", async () => {
  await withFetch(
    Response.json({ sub: "google-subject", email: "person@example.com", email_verified: true }),
    async () => {
      assert.deepEqual(await getOAuthAccountIdentity("gmail", "access-token"), {
        email: "person@example.com",
        subject: "google-subject",
      });
    }
  );
});

test("Google identity rejects unverified identities", async () => {
  await withFetch(
    Response.json({ sub: "google-subject", email: "person@example.com", email_verified: false }),
    async () => assert.equal(await getOAuthAccountIdentity("gmail", "access-token"), null)
  );
});

test("Microsoft identity uses the provider object ID rather than its email address", async () => {
  await withFetch(
    Response.json({ id: "microsoft-object-id", mail: "person@example.com" }),
    async () => {
      assert.deepEqual(await getOAuthAccountIdentity("outlook", "access-token"), {
        email: "person@example.com",
        subject: "microsoft-object-id",
      });
    }
  );
});