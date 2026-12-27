import test from "node:test";
import assert from "node:assert/strict";
import { consumeUsage, USAGE_LIMITS } from "../src/lib/rate-limit.server.js";

function fakeBase44({ mine = 0, everyone = 0 } = {}) {
  const created = [];
  return {
    created,
    asServiceRole: {
      entities: {
        UsageEvent: {
          count: async (query) =>
            query.visitor_id ? mine : everyone,
          create: async (data) => {
            created.push(data);
            return data;
          },
        },
      },
    },
  };
}

test("an allowed action is recorded against the visitor", async () => {
  const base44 = fakeBase44({ mine: 2, everyone: 10 });
  await consumeUsage(base44, "8f14e45f-ceea-4a67-9c3d-1b2a3c4d5e6f", "mail_send");
  assert.equal(base44.created.length, 1);
  assert.equal(base44.created[0].visitor_id, "user:anonymous:8f14e45f-ceea-4a67-9c3d-1b2a3c4d5e6f");
  assert.equal(base44.created[0].kind, "mail_send");
});

test("a visitor over their own budget is refused before any work", async () => {
  const base44 = fakeBase44({ mine: USAGE_LIMITS.calendar_extraction.perVisitor, everyone: 10 });
  await assert.rejects(
    () => consumeUsage(base44, "visitor", "calendar_extraction"),
    /try again in an hour/
  );
  assert.equal(base44.created.length, 0);
});

test("the app-wide budget also stops a request", async () => {
  const base44 = fakeBase44({ mine: 0, everyone: USAGE_LIMITS.imap_connect.perApp });
  await assert.rejects(() => consumeUsage(base44, "visitor", "imap_connect"));
  assert.equal(base44.created.length, 0);
});