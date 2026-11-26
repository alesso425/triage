// The clock the scheduled runs compare against, in the schedule's own timezone.
export function localNow() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const pick = (type) => parts.find((part) => part.type === type)?.value || "";
  const hour = pick("hour") === "24" ? "00" : pick("hour");
  return {
    time: `${hour}:${pick("minute")}`,
    date: `${pick("year")}-${pick("month")}-${pick("day")}`,
  };
}