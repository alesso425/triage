import { z } from "zod";

const MAX_RANGE_MS = 93 * 24 * 60 * 60 * 1000;

export const calendarEventAttendeesSchema = z.array(z.object({
  email: z.string().trim().email("Enter a valid attendee email address.").max(254, "Enter a valid attendee email address."),
  name: z.string().trim().max(200).default(""),
})).max(50).default([]);

function parseDate(value, allDay) {
  if (allDay) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const date = new Date(`${value}T00:00:00.000Z`);
    if (!Number.isFinite(date.getTime())) return null;
    return date.toISOString().slice(0, 10) === value ? date.getTime() : null;
  }
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

export function validateCalendarRange(startValue, endValue) {
  const start = Date.parse(startValue);
  const end = Date.parse(endValue);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end - start > MAX_RANGE_MS) {
    throw new Error("Choose a valid calendar date range.");
  }
  return { start: startValue, end: endValue };
}

export function validateCalendarEvent(event) {
  const start = parseDate(event.start, event.allDay);
  const end = parseDate(event.end, event.allDay);
  if (start === null || end === null || (event.allDay ? end < start : end <= start)) {
    throw new Error("Choose a valid start and end for the event.");
  }
  const attendees = calendarEventAttendeesSchema.parse(event.attendees || []);
  const attendeeByEmail = new Map();
  for (const attendee of attendees) {
    const email = attendee.email.toLowerCase();
    if (!attendeeByEmail.has(email)) attendeeByEmail.set(email, { ...attendee, email });
  }
  return {
    ...event,
    title: event.title.trim(),
    description: event.description || "",
    location: event.location || "",
    attendees: [...attendeeByEmail.values()],
    ...(event.notifyAttendees ? { notifyAttendees: true } : {}),
  };
}