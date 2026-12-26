import { z } from "zod";

export const MAX_CALENDAR_EVENT_EMAIL_TEXT_LENGTH = 12000;

export const calendarEventExtractionInput = z.object({
  subject: z.string().max(300).default(""),
  fromName: z.string().max(200).default(""),
  fromEmail: z.string().max(254).default(""),
  receivedAt: z.string().max(40).default(""),
  to: z.array(z.string().max(254)).max(12).default([]),
  cc: z.array(z.string().max(254)).max(12).default([]),
  body: z.string().max(MAX_CALENDAR_EVENT_EMAIL_TEXT_LENGTH).default(""),
}).strict();

const calendarEventSuggestionSchema = z.object({
  title: z.string().max(180),
  start: z.string().max(40),
  end: z.string().max(40),
  allDay: z.boolean(),
  location: z.string().max(500),
  description: z.string().max(8000),
  candidateEmails: z.array(z.string().max(254)).max(20),
}).strict();

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
    ? value
    : "";
}

function validDateTime(value) {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match || !validDate(match[1])) return "";
  const hour = Number(match[2]);
  const minute = Number(match[3]);
  return hour < 24 && minute < 60 ? value : "";
}

export function normalizeCalendarEventSuggestion(value) {
  const parsed = calendarEventSuggestionSchema.safeParse(value);
  if (!parsed.success) throw new Error("The event extraction returned an invalid event suggestion.");

  const suggestion = parsed.data;
  const emailSet = new Set();
  const candidateEmails = suggestion.candidateEmails
    .map((email) => email.trim().toLowerCase())
    .filter((email) => {
      if (!z.string().email().safeParse(email).success || emailSet.has(email)) return false;
      emailSet.add(email);
      return true;
    });

  return {
    title: suggestion.title.trim(),
    start: suggestion.allDay ? validDate(suggestion.start) : validDateTime(suggestion.start),
    end: suggestion.allDay ? validDate(suggestion.end) : validDateTime(suggestion.end),
    allDay: suggestion.allDay,
    location: suggestion.location.trim(),
    description: suggestion.description.trim(),
    candidateEmails,
  };
}