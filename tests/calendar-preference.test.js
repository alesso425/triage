import test from "node:test";
import assert from "node:assert/strict";
import { saveCalendarProviderPreference } from "../src/lib/calendar-preference.server.js";
import { visitorClientForStoredId } from "../src/lib/visitor.server.js";

function makeSetupClient(rows = []) {
  let nextId = rows.length;
  const matches = (row, query) =>
    query?.$and
      ? query.$and.every((clause) => matches(row, clause))
      : Object.entries(query || {}).every(([key, value]) => row[key] === value);
  const entity = {
    filter: async (query) => ({ items: rows.filter((row) => matches(row, query)) }),
    create: async (data) => {
      const row = { id: `setup-${++nextId}`, ...data };
      rows.push(row);
      return row;
    },
    updateMany: async (query, patch) => {
      const row = rows.find((item) => matches(item, query));
      if (!row) return { updated: 0 };
      Object.assign(row, patch.$set || patch);
      return { updated: 1 };
    },
  };
  return visitorClientForStoredId(
    { asServiceRole: { entities: { TriageSetup: entity } } },
    "user:alice"
  );
}

test("saves the skip choice to a new visitor-owned setup record", async () => {
  const rows = [];
  await saveCalendarProviderPreference(makeSetupClient(rows), "skip");

  assert.deepEqual(rows, [
    {
      id: "setup-1",
      setup_complete: false,
      folder_count: 0,
      focused_source: "gmail",
      calendar_provider: "skip",
      visitor_id: "user:alice",
    },
  ]);
});

test("updates only the current visitor's calendar preference", async () => {
  const rows = [
    { id: "alice-setup", visitor_id: "user:alice", setup_complete: true, calendar_provider: "google" },
    { id: "bob-setup", visitor_id: "user:bob", setup_complete: true, calendar_provider: "outlook" },
  ];
  await saveCalendarProviderPreference(makeSetupClient(rows), "other");

  assert.equal(rows[0].calendar_provider, "other");
  assert.equal(rows[1].calendar_provider, "outlook");
});

test("rejects unsupported calendar provider values", async () => {
  await assert.rejects(
    saveCalendarProviderPreference(makeSetupClient(), "icloud"),
    /Unsupported calendar provider/
  );
});