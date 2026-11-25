import { format, isToday, isYesterday, parseISO } from "date-fns";

export function receivedLabel(value) {
  if (!value) return "";
  const date = typeof value === "string" ? parseISO(value) : value;
  if (Number.isNaN(date.getTime())) return "";
  if (isToday(date)) return format(date, "HH:mm");
  if (isYesterday(date)) return "Yesterday";
  return format(date, "d MMM");
}