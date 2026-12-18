import test from "node:test";
import assert from "node:assert/strict";
import {
  calendarRange,
  dateKey,
  eventDateKey,
  eventOccursOnDate,
  monthGridDays,
  moveCalendarDate,
} from "../src/lib/calendar-dates.js";

test("month range includes every week row shown in the month grid", () => {
  const date = new Date(2026, 6, 14);
  const days = monthGridDays(date);
  const range = calendarRange("month", date);

  assert.equal(days[0].getDay(), 0);
  assert.equal(days.at(-1).getDay(), 6);
  assert.equal(range.start.getTime(), days[0].getTime());
  assert.equal(range.end.getTime(), days.at(-1).getTime() + 24 * 60 * 60 * 1000);
});

test("navigation moves by the selected view and date keys use local calendar days", () => {
  const date = new Date(2026, 6, 14);
  assert.equal(dateKey(moveCalendarDate(date, "day", 1)), "2026-07-15");
  assert.equal(dateKey(moveCalendarDate(date, "week", -1)), "2026-07-07");
  assert.equal(dateKey(moveCalendarDate(date, "month", 1)), "2026-08-01");
});

test("timed events group by the selected timezone while all-day events keep their date", () => {
  assert.equal(eventDateKey({ allDay: false, start: "2026-07-04T01:00:00.000Z" }, "America/Los_Angeles"), "2026-07-03");
  assert.equal(eventDateKey({ allDay: true, start: "2026-07-04" }, "America/Los_Angeles"), "2026-07-04");
  assert.equal(eventOccursOnDate({ allDay: true, start: "2026-07-03", end: "2026-07-04" }, "2026-07-04", "UTC"), true);
});