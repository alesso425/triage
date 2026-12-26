import assert from "node:assert/strict";
import test from "node:test";
import {
  calendarEventExtractionInput,
  normalizeCalendarEventSuggestion,
} from "../src/lib/calendar-event-extraction.js";

const suggestion = {
  title: "Project review",
  start: "2027-04-15T13:30",
  end: "2027-04-15T14:30",
  allDay: false,
  location: "Room 4",
  description: "Review the launch plan.",
  candidateEmails: ["alex@example.com"],
};

test("email extraction input is bounded across message fields", () => {
  const valid = calendarEventExtractionInput.safeParse({
    subject: "Planning",
    fromName: "Alex",
    fromEmail: "alex@example.com",
    receivedAt: "2027-04-14T10:00:00Z",
    to: ["team@example.com"],
    cc: [],
    body: "Please meet tomorrow.",
  });
  assert.equal(valid.success, true);

  const oversizedBody = calendarEventExtractionInput.safeParse({
    subject: "Planning",
    body: "x".repeat(12001),
  });
  assert.equal(oversizedBody.success, false);

  const tooManyRecipients = calendarEventExtractionInput.safeParse({
    subject: "Planning",
    to: Array.from({ length: 13 }, (_, index) => `person${index}@example.com`),
    body: "Meet tomorrow.",
  });
  assert.equal(tooManyRecipients.success, false);
});

test("event suggestion normalization keeps missing or ambiguous dates unset", () => {
  const result = normalizeCalendarEventSuggestion({
    ...suggestion,
    start: "",
    end: "TBD",
  });

  assert.equal(result.start, "");
  assert.equal(result.end, "");
  assert.equal(result.allDay, false);
});

test("event suggestion normalization validates fields and candidate email addresses", () => {
  const result = normalizeCalendarEventSuggestion({
    ...suggestion,
    candidateEmails: ["Alex@Example.com", "not-an-email", "alex@example.com"],
  });

  assert.deepEqual(result, {
    ...suggestion,
    candidateEmails: ["alex@example.com"],
  });
  assert.equal(
    normalizeCalendarEventSuggestion({ ...suggestion, start: "2027-02-30T13:30" }).start,
    ""
  );
});

test("invalid structured extraction responses fail instead of producing an event draft", () => {
  assert.throws(
    () => normalizeCalendarEventSuggestion({ ...suggestion, title: 12 }),
    /invalid event suggestion/i
  );
});