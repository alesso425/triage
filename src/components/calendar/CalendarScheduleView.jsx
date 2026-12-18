import CalendarEventButton from "@/components/calendar/CalendarEventButton";
import { addDays, dateKey, eventOccursOnDate, formatCalendarDate, startOfDay } from "@/lib/calendar-dates";

export default function CalendarScheduleView({ date, view, events, timeZone, loading, onSelect, onCreate }) {
  const start = view === "day" ? startOfDay(date) : addDays(startOfDay(date), -date.getDay());
  const days = Array.from({ length: view === "day" ? 1 : 7 }, (_, index) => addDays(start, index));
  return (
    <div className={`grid gap-3 ${view === "week" ? "md:grid-cols-7" : "grid-cols-1"}`}>
      {days.map((day) => {
        const key = dateKey(day);
        const dayEvents = events.filter((event) => eventOccursOnDate(event, key, timeZone));
        return (
          <section key={key} className="min-h-48 rounded-2xl border border-border/70 p-3">
            <button type="button" onClick={() => onCreate(key)} className="mb-3 w-full text-left">
              <span className="block text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{formatCalendarDate(day, { weekday: "short" }, timeZone)}</span>
              <span className="mt-1 block font-display text-xl">{formatCalendarDate(day, { month: "short", day: "numeric" }, timeZone)}</span>
            </button>
            <div className="space-y-2">
              {dayEvents.map((event) => <CalendarEventButton key={event.id} event={event} timeZone={timeZone} onSelect={onSelect} />)}
              {!dayEvents.length && !loading ? <p className="text-xs text-muted-foreground">No events</p> : null}
            </div>
          </section>
        );
      })}
      {loading ? <p className="text-xs text-muted-foreground">Refreshing calendar…</p> : null}
    </div>
  );
}