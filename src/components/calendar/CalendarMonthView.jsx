import CalendarEventButton from "@/components/calendar/CalendarEventButton";
import { dateKey, eventOccursOnDate, monthGridDays } from "@/lib/calendar-dates";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function CalendarMonthView({ date, todayKey, events, timeZone, loading, onSelect, onCreate }) {
  const days = monthGridDays(date);
  return (
    <div className="overflow-hidden rounded-2xl border border-border/70">
      <div className="grid grid-cols-7 border-b border-border/70 bg-secondary/30">
        {WEEKDAYS.map((day) => <div key={day} className="px-2 py-3 text-center text-[10px] uppercase tracking-wider text-muted-foreground">{day}</div>)}
      </div>
      <div className="grid grid-cols-7">
        {days.map((day) => {
          const key = dateKey(day);
          const dayEvents = events.filter((event) => eventOccursOnDate(event, key, timeZone));
          return (
            <section key={key} className={`min-h-28 border-b border-r border-border/60 p-1.5 sm:min-h-32 sm:p-2 ${day.getMonth() === date.getMonth() ? "" : "bg-secondary/20"}`}>
              <button type="button" onClick={() => onCreate(key)} className="mb-1 flex h-7 w-7 items-center justify-center rounded-full text-xs text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label={`Add event on ${key}`}>
                <span className={key === todayKey ? "font-semibold text-primary" : ""}>{day.getDate()}</span>
              </button>
              <div className="space-y-1">
                {dayEvents.slice(0, 3).map((event) => <CalendarEventButton key={event.id} event={event} timeZone={timeZone} onSelect={onSelect} compact />)}
                {dayEvents.length > 3 ? <p className="px-2 text-[10px] text-muted-foreground">+{dayEvents.length - 3} more</p> : null}
              </div>
            </section>
          );
        })}
      </div>
      {loading ? <p className="border-t border-border/60 px-4 py-2 text-xs text-muted-foreground">Refreshing calendar…</p> : null}
    </div>
  );
}