import test from "node:test";
import assert from "node:assert/strict";
import {
  hashClientState,
  matchesClientState,
  outlookSubscriptionExpiresAt,
  outlookSubscriptionPayload,
  parseOutlookNotifications,
} from "../src/lib/outlook-notifications.js";

test("subscription payload requests only new messages and a bounded lifetime", () => {
  const now = Date.parse("2025-03-01T10:00:00.000Z");
  assert.deepEqual(outlookSubscriptionPayload("https://triage.example/api/webhooks/outlook", "secret", now), {
    changeType: "created",
    notificationUrl: "https://triage.example/api/webhooks/outlook",
    resource: "me/messages",
    expirationDateTime: "2025-03-03T10:00:00.000Z",
    clientState: "secret",
  });
  assert.equal(outlookSubscriptionExpiresAt(now), "2025-03-03T10:00:00.000Z");
});

test("notification parsing accepts bounded created events and rejects malformed or unrelated events", () => {
  assert.deepEqual(
    parseOutlookNotifications({
      value: [
        { changeType: "created", subscriptionId: "sub-1", clientState: "secret" },
        { changeType: "updated", subscriptionId: "sub-2", clientState: "secret" },
        { changeType: "created", subscriptionId: "", clientState: "secret" },
        { changeType: "created", subscriptionId: "sub-3", clientState: "x".repeat(129) },
      ],
    }),
    [{ subscriptionId: "sub-1", clientState: "secret" }]
  );
  assert.deepEqual(parseOutlookNotifications({ value: Array(101).fill({}) }), []);
  assert.deepEqual(parseOutlookNotifications(null), []);
});

test("client state is stored as a hash and mismatched values fail verification", async () => {
  const secret = "high-entropy-client-state";
  const digest = await hashClientState(secret);
  assert.match(digest, /^[a-f0-9]{64}$/);
  assert.equal(await matchesClientState(secret, digest), true);
  assert.equal(await matchesClientState(`${secret}!`, digest), false);
  assert.equal(await matchesClientState(secret, "not-a-hash"), false);
});
