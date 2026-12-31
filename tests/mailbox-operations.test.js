import assert from "node:assert/strict";
import test from "node:test";
import { executeMailboxActions } from "../src/lib/automation-actions.js";
import {
  deleteImapMailbox,
  deleteMailboxRecords,
} from "../src/lib/mailbox-lifecycle.js";
import { restoreMailboxMessage } from "../src/lib/mailbox-restore.js";
import { getFreshAccessToken } from "../src/lib/oauth-refresh.js";
import { runForEachVisitor } from "../src/lib/scheduled-visitors.js";
import { withSyncLease } from "../src/lib/sync-lease.js";
import { classifyMessages } from "../src/lib/triage.server.js";

function classifierReturning(results) {
  return {
    asServiceRole: {
      integrations: {
        Core: {
          InvokeLLM: async () => ({ results }),
        },
      },
    },
  };
}

test("a classifier that omits one message still keeps the verdicts it returned", async () => {
  const verdicts = await classifyMessages(
    classifierReturning([
      {
        id: "one",
        summary: "A message",
        importance: "high",
        needs_reply: true,
        reason: "Waiting on a decision",
        suggested_folder: " Finance ",
      },
    ]),
    [{ id: "one" }, { id: "two" }],
    ["Finance"]
  );

  assert.equal(verdicts.length, 1);
  assert.equal(verdicts[0].id, "one");
  // Whitespace from the model still resolves to the real folder name.
  assert.equal(verdicts[0].suggested_folder, "Finance");
  assert.equal(verdicts[0].classified, true);
});

test("a classifier reply that matches no message is reported as unusable", async () => {
  await assert.rejects(
    classifyMessages(
      classifierReturning([
        {
          id: "some-other-id",
          summary: "A message",
          importance: "normal",
          needs_reply: false,
          reason: "No action",
          suggested_folder: "",
        },
      ]),
      [{ id: "one" }],
      ["Finance"]
    ),
    /no usable results/
  );
});

test("expired OAuth credentials report reauthorization instead of reusing an expired token", async () => {
  let saved = false;
  await assert.rejects(
    getFreshAccessToken(
      {
        access_token: "expired-access-token",
        refresh_token: "refresh-token",
        expires_at: "2020-01-01T00:00:00.000Z",
      },
      {
        provider: "Gmail",
        now: () => Date.now(),
        refresh: async () => {
          const error = new Error("invalid grant");
          error.code = "invalid_grant";
          throw error;
        },
        save: async () => {
          saved = true;
        },
      }
    ),
    /Gmail authorization expired/
  );
  assert.equal(saved, false);
});

test("automation reports a failed provider move and continues processing other messages", async () => {
  const { completed, failed } = await executeMailboxActions(
    [
      { type: "file", target_folder: "Finance", record: { id: "one", subject: "Invoice" } },
      { type: "file", target_folder: "Team", record: { id: "two", subject: "Standup" } },
    ],
    async ({ record }) => {
      if (record.id === "one") throw new Error("Gmail 503: unavailable");
      return { moved: true };
    }
  );

  assert.equal(completed.length, 1);
  assert.deepEqual(failed, [
    {
      id: "one",
      subject: "Invoice",
      action: "file",
      target_folder: "Finance",
      error: "Gmail 503: unavailable",
    },
  ]);
});

test("a concurrent duplicate sync is skipped while the first lease is active", async () => {
  const state = { claimId: "", until: "" };
  const entity = {
    async updateMany(query, patch) {
      if (query.sync_claim_id) {
        if (state.claimId !== query.sync_claim_id) return { updated: 0 };
        state.claimId = "";
        state.until = "";
        return { updated: 1 };
      }
      const expiredBefore = query.$or[0].sync_claim_until.$lt;
      if (state.claimId && state.until >= expiredBefore) return { updated: 0 };
      state.claimId = patch.$set.sync_claim_id;
      state.until = patch.$set.sync_claim_until;
      return { updated: 1 };
    },
  };
  let releaseFirst;
  let firstStarted;
  const started = new Promise((resolve) => {
    firstStarted = resolve;
  });
  const firstGate = new Promise((resolve) => {
    releaseFirst = resolve;
  });
  let calls = 0;
  const first = withSyncLease(entity, "setup-1", async () => {
    calls += 1;
    firstStarted();
    await firstGate;
    return { synced: true };
  });

  await started;
  const duplicate = await withSyncLease(entity, "setup-1", async () => {
    calls += 1;
    return { synced: true };
  });
  assert.deepEqual(duplicate, { skipped: "already_running" });
  releaseFirst();
  assert.deepEqual(await first, { synced: true });
  assert.equal(calls, 1);
  assert.equal(state.claimId, "");
});

test("scheduled sync reports expired credentials per visitor and continues to other workspaces", async () => {
  const result = await runForEachVisitor(
    [{ visitor_id: "user:one" }, { visitor_id: "user:two" }],
    async (setup) => {
      if (setup.visitor_id === "user:one") {
        throw new Error("Gmail authorization expired. Reconnect this mailbox.");
      }
      return { imported: 2, errors: [] };
    }
  );

  assert.equal(result.results.length, 1);
  assert.deepEqual(result.failures, [
    {
      visitor_id: "user:one",
      error: "Gmail authorization expired. Reconnect this mailbox.",
    },
  ]);
});

test("disconnect cleanup removes only the selected IMAP mailbox's records and credentials", async () => {
  const names = [
    "MailMessage",
    "MailFolder",
    "FolderRule",
    "MailTrash",
    "MailBackfill",
    "MailWebhookSubscription",
    "MailCredential",
    "MailAccount",
  ];
  const rows = Object.fromEntries(
    names.map((name) => [
      name,
      [
        { id: name === "MailAccount" ? "one" : `${name}-one`, source: "imap:one", account_id: "one" },
        { id: name === "MailAccount" ? "two" : `${name}-two`, source: "imap:two", account_id: "two" },
      ],
    ])
  );
  const entities = Object.fromEntries(
    names.map((name) => [
      name,
      {
        async deleteMany(query) {
          const before = rows[name].length;
          rows[name] = rows[name].filter((row) =>
            Object.entries(query).some(([key, value]) => row[key] !== value)
          );
          return { deleted: before - rows[name].length };
        },
        async delete(id) {
          rows[name] = rows[name].filter((row) => row.id !== id);
        },
      },
    ])
  );

  await deleteImapMailbox(entities, "imap:one", "one");
  assert.ok(names.every((name) => rows[name].length === 1));
  assert.ok(rows.MailAccount.some((row) => row.id === "two"));
  assert.ok(rows.MailMessage[0].id.endsWith("-two"));
});

test("disconnect cleanup reports provider-data deletion failures instead of claiming success", async () => {
  let laterTableCalled = false;
  const providerError = new Error("Base44 storage unavailable");
  const entities = {
    MailMessage: { deleteMany: async () => ({ deleted: 1 }) },
    MailFolder: { deleteMany: async () => { throw providerError; } },
    FolderRule: { deleteMany: async () => { laterTableCalled = true; } },
  };
  await assert.rejects(deleteMailboxRecords(entities, "gmail"), providerError);
  assert.equal(laterTableCalled, false);
});

test("restore leaves the trash record untouched when the provider restore fails", async () => {
  let appRestoreCalled = false;
  let trashRemoved = false;
  await assert.rejects(
    restoreMailboxMessage({
      record: { id: "trash-1" },
      restoreAtProvider: async () => {
        throw new Error("Outlook 401: token expired");
      },
      restoreInApp: async () => {
        appRestoreCalled = true;
      },
      removeTrashRecord: async () => {
        trashRemoved = true;
      },
    }),
    /Outlook 401/
  );
  assert.equal(appRestoreCalled, false);
  assert.equal(trashRemoved, false);
});

test("successful restore updates the app record before removing the trash snapshot", async () => {
  const events = [];
  const result = await restoreMailboxMessage({
    record: { id: "trash-1" },
    restoreAtProvider: async () => {
      events.push("provider");
      return "outlook-new-id";
    },
    restoreInApp: async (_record, externalId) => {
      events.push(`app:${externalId}`);
    },
    removeTrashRecord: async (id) => {
      events.push(`trash:${id}`);
    },
  });
  assert.deepEqual(result, { restored: true });
  assert.deepEqual(events, ["provider", "app:outlook-new-id", "trash:trash-1"]);
});