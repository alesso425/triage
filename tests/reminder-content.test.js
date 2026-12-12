import assert from "node:assert/strict";
import test from "node:test";
import { hasAttention, reminderContent } from "../src/lib/reminder-content.js";

test("daytime reminder reports reply and important-email counts with correct plurals", () => {
  assert.deepEqual(reminderContent("morning", "2026-12-11", { replies: 1, important: 2 }), {
    title: "Good morning!",
    body: "Your Triage is ready: 1 message needs a reply, 2 important emails to look at.",
    tag: "triage-morning-2026-12-11",
    url: "/",
  });
});

test("nighttime reminder reports the number of important emails to track", () => {
  assert.equal(
    reminderContent("bedtime", "2026-12-11", { important: 1 }).body,
    "You have 1 important email to keep track of."
  );
});

test("empty reminders can be suppressed only when neither attention count is positive", () => {
  assert.equal(hasAttention({ replies: 0, important: 0 }), false);
  assert.equal(hasAttention({ replies: 1, important: 0 }), true);
  assert.equal(hasAttention({ replies: 0, important: 2 }), true);
});
