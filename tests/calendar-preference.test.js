import test from "node:test";
import assert from "node:assert/strict";
import { saveCalendarProviderPreference } from "../src/lib/calendar-preference.server.js";
import { CALENDAR_PROVIDER_VALUES } from "../src/lib/calendar-provider.js";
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

test("accepts all four Setup calendar choices", async () => {
  assert.deepEqual(CALENDAR_PROVIDER_VALUES, ["google", "outlook", "other", "skip"]);

  for (const provider of CALENDAR_PROVIDER_VALUES) {
    const rows = [];
    await saveCalendarProviderPreference(makeSetupClient(rows), provider);
    assert.equal(rows[0].calendar_provider, provider);
  }
});

test("updates only the current visitor's calendar preference without changing setup or mailbox fields", async () => {
  const rows = [
    {
      id: "alice-setup",
      visitor_id: "user:alice",
      setup_complete: true,
      folder_count: 4,
      focused_source: "outlook",
      gmail_connected: true,
      outlook_connected: true,
      morning_time: "08:00",
      timezone: "America/Los_Angeles",
      calendar_provider: "google",
    },
    { id: "bob-setup", visitor_id: "user:bob", setup_complete: true, calendar_provider: "outlook" },
  ];
  await saveCalendarProviderPreference(makeSetupClient(rows), "other");

  assert.deepEqual(rows[0], {
    id: "alice-setup",
    visitor_id: "user:alice",
    setup_complete: true,
    folder_count: 4,
    focused_source: "outlook",
    gmail_connected: true,
    outlook_connected: true,
    morning_time: "08:00",
    timezone: "America/Los_Angeles",
    calendar_provider: "other",
  });
  assert.deepEqual(rows[1], {
    id: "bob-setup",
    visitor_id: "user:bob",
    setup_complete: true,
    calendar_provider: "outlook",
  });
});

test("rejects unsupported calendar provider values", async () => {
  await assert.rejects(
    saveCalendarProviderPreference(makeSetupClient(), "icloud"),
    /Unsupported calendar provider/
  );
});