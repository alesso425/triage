export const CALENDAR_VIEWS = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "agenda", label: "Agenda" },
];

export function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addDays(date, amount) {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  return next;
}

export function monthGridDays(date) {
  const first = new Date(date.getFullYear(), date.getMonth(), 1);
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  const start = addDays(first, -first.getDay());
  const end = addDays(last, 6 - last.getDay());
  const days = [];
  for (let day = start; day <= end; day = addDays(day, 1)) days.push(day);
  return days;
}

export function calendarRange(view, date) {
  if (view === "month") {
    const days = monthGridDays(date);
    return { start: startOfDay(days[0]), end: addDays(startOfDay(days.at(-1)), 1) };
  }
  if (view === "week") {
    const start = addDays(startOfDay(date), -date.getDay());
    return { start, end: addDays(start, 7) };
  }
  const start = startOfDay(date);
  return { start, end: addDays(start, view === "agenda" ? 30 : 1) };
}

export function moveCalendarDate(date, view, direction) {
  if (view === "month") return new Date(date.getFullYear(), date.getMonth() + direction, 1);
  return addDays(date, direction * (view === "week" ? 7 : view === "agenda" ? 30 : 1));
}

export function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function eventDateKey(event, timeZone) {
  if (event.allDay) return event.start;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(event.start));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function eventOccursOnDate(event, key, timeZone) {
  const start = eventDateKey(event, timeZone);
  const end = event.allDay
    ? event.end
    : eventDateKey({ ...event, start: new Date(new Date(event.end).getTime() - 1).toISOString() }, timeZone);
  return key >= start && key <= end;
}

export function formatCalendarDate(date, options, timeZone) {
  return date.toLocaleDateString("en-US", { ...options, timeZone });
}

export function formatEventTime(event, timeZone) {
  if (event.allDay) return "All day";
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(new Date(event.start));
}

export function localDateTimeInput(value, timeZone) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(value));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
}

export function localDateTimeToIso(value) {
  return new Date(value).toISOString();
}