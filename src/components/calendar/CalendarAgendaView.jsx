import CalendarEventButton from "@/components/calendar/CalendarEventButton";
import { eventDateKey, formatCalendarDate } from "@/lib/calendar-dates";

export default function CalendarAgendaView({ events, timeZone, loading, onSelect, onCreate }) {
  const groups = new Map();
  for (const event of events) {
    const key = eventDateKey(event, timeZone);
    groups.set(key, [...(groups.get(key) || []), event]);
  }
  const days = [...groups.keys()].sort();
  return (
    <div className="space-y-3">
      {days.map((key) => (
        <section key={key} className="rounded-2xl border border-border/70 p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="font-medium">{formatCalendarDate(new Date(`${key}T12:00:00`), { weekday: "long", month: "long", day: "numeric" }, timeZone)}</h2>
            <button type="button" onClick={() => onCreate(key)} className="text-xs text-muted-foreground hover:text-foreground">Add event</button>
          </div>
          <div className="space-y-2">
            {groups.get(key).map((event) => <CalendarEventButton key={event.id} event={event} timeZone={timeZone} onSelect={onSelect} />)}
          </div>
        </section>
      ))}
      {!days.length && !loading ? <p className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Nothing scheduled in this range.</p> : null}
      {loading ? <p className="text-xs text-muted-foreground">Refreshing calendar…</p> : null}
    </div>
  );
}