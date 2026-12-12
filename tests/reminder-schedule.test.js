import assert from "node:assert/strict";
import test from "node:test";
import { getReminderOccurrence } from "../src/lib/reminder-schedule.js";

test("matches the reminder time in the saved device timezone", () => {
  const setup = { morning_time: "07:15", timezone: "America/New_York" };
  assert.deepEqual(
    getReminderOccurrence(setup, "morning", Date.parse("2026-12-11T12:15:00.000Z")),
    { date: "2026-12-11", time: "07:15", timezone: "America/New_York" }
  );
  assert.equal(
    getReminderOccurrence(setup, "morning", Date.parse("2026-12-11T12:26:00.000Z")),
    null
  );
});

test("uses the configured bedtime only when it is enabled", () => {
  const setup = {
    bedtime_enabled: false,
    bedtime_time: "21:00",
    timezone: "America/New_York",
  };
  const now = Date.parse("2026-12-12T02:00:00.000Z");
  assert.equal(getReminderOccurrence(setup, "bedtime", now), null);
  assert.deepEqual(
    getReminderOccurrence({ ...setup, bedtime_enabled: true }, "bedtime", now),
    { date: "2026-12-11", time: "21:00", timezone: "America/New_York" }
  );
});

test("matches five-minute reminder choices on a ten-minute scheduler, including midnight", () => {
  assert.deepEqual(
    getReminderOccurrence(
      { morning_time: "07:05", timezone: "America/New_York" },
      "morning",
      Date.parse("2026-12-11T12:10:00.000Z")
    ),
    { date: "2026-12-11", time: "07:05", timezone: "America/New_York" }
  );
  assert.deepEqual(
    getReminderOccurrence(
      {
        bedtime_enabled: true,
        bedtime_time: "23:55",
        timezone: "America/New_York",
      },
      "bedtime",
      Date.parse("2026-12-12T05:00:00.000Z")
    ),
    { date: "2026-12-11", time: "23:55", timezone: "America/New_York" }
  );
});

test("rejects invalid timezones and reminder kinds", () => {
  assert.throws(() => getReminderOccurrence({ timezone: "not-a-timezone" }, "morning", 0));
  assert.throws(() => getReminderOccurrence({}, "afternoon", 0));
  assert.equal(
    getReminderOccurrence({ morning_time: "not-a-time", timezone: "UTC" }, "morning", 0),
    null
  );
});
