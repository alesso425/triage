import { formatEventTime } from "@/lib/calendar-dates";

export default function CalendarEventButton({ event, timeZone, onSelect, compact = false }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(event)}
      className={`block w-full truncate rounded-lg bg-secondary px-2 py-1 text-left text-xs text-foreground transition-colors hover:bg-secondary/70 ${compact ? "" : "text-sm"}`}
      title={event.title}
    >
      <span className="font-medium">{compact ? "" : `${formatEventTime(event, timeZone)} · `}</span>
      {event.title}
    </button>
  );
}