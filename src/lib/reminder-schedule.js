const DEFAULT_TIMEZONE = "America/New_York";

export function getReminderOccurrence(setup, kind, now = Date.now()) {
  if (kind !== "morning" && kind !== "bedtime") {
    throw new Error("Unsupported Triage reminder type.");
  }
  if (kind === "bedtime" && !setup.bedtime_enabled) return null;

  const timezone = setup.timezone || DEFAULT_TIMEZONE;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(now));
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  let date = `${values.year}-${values.month}-${values.day}`;
  const currentTime = `${values.hour}:${values.minute}`;
  const scheduledTime =
    kind === "morning" ? setup.morning_time || "07:00" : setup.bedtime_time || "21:00";
  const [currentHour, currentMinute] = currentTime.split(":").map(Number);
  const [scheduledHour, scheduledMinute] = scheduledTime.split(":").map(Number);
  const currentMinutes = currentHour * 60 + currentMinute;
  const scheduledMinutes = scheduledHour * 60 + scheduledMinute;
  if (
    !Number.isInteger(scheduledHour) ||
    !Number.isInteger(scheduledMinute) ||
    scheduledHour < 0 ||
    scheduledHour > 23 ||
    scheduledMinute < 0 ||
    scheduledMinute > 59
  ) {
    return null;
  }
  let elapsed = currentMinutes - scheduledMinutes;

  if (elapsed < 0 && currentMinutes + 1440 - scheduledMinutes <= 10) {
    const previousDate = new Date(`${date}T00:00:00.000Z`);
    previousDate.setUTCDate(previousDate.getUTCDate() - 1);
    date = previousDate.toISOString().slice(0, 10);
    elapsed += 1440;
  }
  if (elapsed < 0 || elapsed > 10) return null;
  return { date, time: scheduledTime, timezone };
}
