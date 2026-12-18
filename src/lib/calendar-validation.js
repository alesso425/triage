const MAX_RANGE_MS = 93 * 24 * 60 * 60 * 1000;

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
  return {
    ...event,
    title: event.title.trim(),
    description: event.description || "",
    location: event.location || "",
  };
}