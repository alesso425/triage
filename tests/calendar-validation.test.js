import test from "node:test";
import assert from "node:assert/strict";
import { validateCalendarEvent, validateCalendarRange } from "../src/lib/calendar-validation.js";

test("accepts one-day all-day events and trims their titles", () => {
  assert.deepEqual(validateCalendarEvent({
    title: " Planning ",
    allDay: true,
    start: "2026-07-04",
    end: "2026-07-04",
  }), {
    title: "Planning",
    allDay: true,
    start: "2026-07-04",
    end: "2026-07-04",
    description: "",
    location: "",
    attendees: [],
  });
});

test("validates and deduplicates event attendee email addresses", () => {
  assert.deepEqual(validateCalendarEvent({
    title: "Planning",
    allDay: false,
    start: "2026-07-04T10:00:00Z",
    end: "2026-07-04T11:00:00Z",
    attendees: [
      { email: "Alex@Example.com", name: "Alex" },
      { email: "alex@example.com", name: "Duplicate" },
    ],
  }).attendees, [{ email: "alex@example.com", name: "Alex" }]);

  assert.throws(() => validateCalendarEvent({
    title: "Planning",
    allDay: false,
    start: "2026-07-04T10:00:00Z",
    end: "2026-07-04T11:00:00Z",
    attendees: [{ email: "not-an-email" }],
  }), /valid attendee email/i);

  assert.throws(() => validateCalendarEvent({
    title: "Planning",
    allDay: false,
    start: "2026-07-04T10:00:00Z",
    end: "2026-07-04T11:00:00Z",
    attendees: Array.from({ length: 51 }, (_, index) => ({ email: `guest${index}@example.com` })),
  }));
});

test("rejects invalid dates and events that end before they start", () => {
  assert.throws(() => validateCalendarEvent({ title: "Bad date", allDay: true, start: "2026-02-30", end: "2026-03-01" }), /valid start and end/);
  assert.throws(() => validateCalendarEvent({ title: "Bad time", allDay: false, start: "2026-07-04T11:00:00Z", end: "2026-07-04T10:00:00Z" }), /valid start and end/);
});

test("bounds calendar event queries to a valid 93-day window", () => {
  assert.equal(validateCalendarRange("2026-07-01T00:00:00Z", "2026-08-01T00:00:00Z").end, "2026-08-01T00:00:00Z");
  assert.throws(() => validateCalendarRange("2026-07-01T00:00:00Z", "2027-01-01T00:00:00Z"), /valid calendar date range/);
});