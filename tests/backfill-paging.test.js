import assert from "node:assert/strict";
import test from "node:test";
import {
  encodeBackfillCursor,
  epochSeconds,
  oldestStamp,
  pageHasMore,
  parseBackfillCursor,
} from "../src/lib/backfill-cursor.js";
import { orderRulesForPrecedence } from "../src/lib/mailbox-rules.js";

test("a backfill cursor keeps the provider marker and its fallback timestamp", () => {
  const cursor = encodeBackfillCursor({ token: "gmail-page-2", before: "1700000000" });
  assert.deepEqual(parseBackfillCursor(cursor), {
    token: "gmail-page-2",
    next: "",
    before: "1700000000",
  });
});

test("an Outlook cursor keeps the next link", () => {
  const link = "https://graph.microsoft.com/v1.0/me/messages?$skiptoken=abc";
  const cursor = encodeBackfillCursor({ next: link, before: "2026-01-02T00:00:00Z" });
  assert.deepEqual(parseBackfillCursor(cursor), {
    token: "",
    next: link,
    before: "2026-01-02T00:00:00Z",
  });
});

test("a cursor saved before page markers resumes from its timestamp", () => {
  assert.deepEqual(parseBackfillCursor("1700000000"), {
    token: "",
    next: "",
    before: "1700000000",
  });
  assert.deepEqual(parseBackfillCursor(""), { token: "", next: "", before: "" });
});

test("the walk continues while the provider hands out a page marker", () => {
  assert.equal(pageHasMore({ count: 40, batch: 40, marker: "next-page" }), true);
  assert.equal(pageHasMore({ count: 40, batch: 40, marker: "" }), false);
  assert.equal(pageHasMore({ count: 0, batch: 40, marker: "next-page" }), false);
});

test("a mailbox without page markers stops on a short page", () => {
  assert.equal(pageHasMore({ count: 12, batch: 40 }), false);
  assert.equal(pageHasMore({ count: 40, batch: 40 }), true);
});

test("the fallback timestamp is the oldest message on the page", () => {
  const records = [
    { received_at: "2026-03-02T10:00:00Z" },
    { received_at: "2026-01-11T08:30:00Z" },
    { received_at: "2026-02-01T00:00:00Z" },
  ];
  assert.equal(oldestStamp(records), "2026-01-11T08:30:00Z");
  assert.equal(epochSeconds("2026-01-11T08:30:00Z"), "1768120200");
  assert.equal(epochSeconds(""), "");
});

test("the newest matching rule wins, and the list is not mutated", () => {
  const older = { id: "old", match_value: "invoice", created_date: "2026-01-01T00:00:00Z" };
  const newer = { id: "new", match_value: "invoice", created_date: "2026-05-01T00:00:00Z" };
  const legacy = { id: "legacy", match_value: "invoice" };
  const rules = [older, legacy, newer];

  assert.deepEqual(
    orderRulesForPrecedence(rules).map((rule) => rule.id),
    ["new", "old", "legacy"]
  );
  assert.deepEqual(
    rules.map((rule) => rule.id),
    ["old", "legacy", "new"]
  );
});