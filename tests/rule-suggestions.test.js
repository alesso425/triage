import assert from "node:assert/strict";
import test from "node:test";
import { suggestMailboxRules } from "../src/lib/rule-suggestions.js";

const now = Date.parse("2026-03-01T12:00:00.000Z");
const messages = (count, values = {}) =>
  Array.from({ length: count }, (_, index) => ({
    id: `message-${index}`,
    received_at: new Date(now - index * 60 * 60 * 1000).toISOString(),
    folder: "Inbox",
    ...values,
  }));

test("suggests repeated sender and normalized subject trends with a rationale", () => {
  const suggestions = suggestMailboxRules({
    source: "gmail",
    now,
    messages: [
      ...messages(4, { from_email: "billing@vendor.test", from_name: "Vendor Billing", subject: "Invoice #A100 due" }),
      ...messages(3, { from_email: "other@vendor.test", subject: "Re: Project Aurora update 123" }),
      ...messages(3, { from_email: "another@vendor.test", subject: "Project Aurora update 456" }),
    ],
  });

  assert.ok(suggestions.some((suggestion) => suggestion.kind === "sender"));
  const subjectSuggestion = suggestions.find((suggestion) => suggestion.kind === "subject");
  assert.equal(subjectSuggestion.matchValue, "project aurora");
  assert.match(subjectSuggestion.reason, /recent emails/);
});

test("does not suggest groups below thresholds, stale mail, or existing rules", () => {
  const oldMessages = messages(4, {
    from_email: "old@vendor.test",
    subject: "Old project update",
    received_at: new Date(now - 31 * 24 * 60 * 60 * 1000).toISOString(),
  });
  const suggestions = suggestMailboxRules({
    source: "outlook",
    now,
    messages: [...oldMessages, ...messages(2, { from_email: "few@vendor.test", subject: "Only two words" })],
    rules: [{ match_value: "few@vendor.test", enabled: true }],
  });

  assert.deepEqual(suggestions, []);
});

test("does not suggest unsupported IMAP rules", () => {
  assert.deepEqual(
    suggestMailboxRules({
      source: "imap:account-1",
      now,
      messages: messages(5, { from_email: "repeat@vendor.test", subject: "Repeated topic" }),
    }),
    []
  );
});
