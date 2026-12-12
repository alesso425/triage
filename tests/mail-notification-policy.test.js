import test from "node:test";
import assert from "node:assert/strict";
import {
  eligibleMailAlertRecipients,
  getMailAlertPreference,
} from "../src/lib/mail-notification-policy.js";

const message = {
  id: "mail-1",
  source: "gmail",
  folder: "Finance",
  created_date: "2025-03-01T10:00:00.000Z",
};

test("folder alert preference applies only to messages added after opt-in", () => {
  const folders = [
    {
      source: "gmail",
      name: "Finance",
      notify_enabled: true,
      notify_since: "2025-03-01T09:00:00.000Z",
    },
  ];
  assert.deepEqual(getMailAlertPreference(message, folders, []), { folderName: "Finance" });
  assert.equal(
    getMailAlertPreference(
      message,
      [{ ...folders[0], notify_since: "2025-03-01T11:00:00.000Z" }],
      []
    ),
    null
  );
});

test("rule alert requires the matching enabled rule and filed destination", () => {
  const rule = {
    id: "rule-1",
    source: "gmail",
    target_folder: "Finance",
    enabled: true,
    notify_enabled: true,
    notify_since: "2025-03-01T09:00:00.000Z",
  };
  assert.deepEqual(
    getMailAlertPreference({ ...message, notification_rule_id: "rule-1" }, [], [rule]),
    { folderName: "Finance" }
  );
  assert.equal(
    getMailAlertPreference({ ...message, notification_rule_id: "rule-1" }, [], [
      { ...rule, enabled: false },
    ]),
    null
  );
  assert.equal(
    getMailAlertPreference({ ...message, notification_rule_id: "rule-1", folder: "Inbox" }, [], [
      rule,
    ]),
    null
  );
});

test("already-notified and pre-opt-in messages are not delivered again", () => {
  const folders = [
    {
      source: "gmail",
      name: "Finance",
      notify_enabled: true,
      notify_since: "2025-03-01T09:00:00.000Z",
    },
  ];
  assert.equal(
    getMailAlertPreference({ ...message, push_notified_at: "2025-03-01T10:01:00.000Z" }, folders, []),
    null
  );
  assert.deepEqual(
    eligibleMailAlertRecipients(message, [
      { endpoint: "old-device", mail_alerts_since: "2025-03-01T11:00:00.000Z" },
      { endpoint: "new-device", mail_alerts_since: "2025-03-01T09:00:00.000Z" },
      { endpoint: "legacy-device" },
    ]).map((subscription) => subscription.endpoint),
    ["new-device", "legacy-device"]
  );
});
