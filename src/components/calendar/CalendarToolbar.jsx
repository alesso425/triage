import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight, Plus, RefreshCw } from "lucide-react";
import { addDays, calendarRange, CALENDAR_VIEWS, formatCalendarDate } from "@/lib/calendar-dates";

function dateLabel(view, date, timeZone) {
  if (view === "month") return formatCalendarDate(date, { month: "long", year: "numeric" }, timeZone);
  if (view === "day") return formatCalendarDate(date, { weekday: "long", month: "long", day: "numeric", year: "numeric" }, timeZone);
  const range = calendarRange(view, date);
  const last = addDays(range.end, -1);
  return `${formatCalendarDate(range.start, { month: "short", day: "numeric" }, timeZone)} – ${formatCalendarDate(last, { month: "short", day: "numeric", year: "numeric" }, timeZone)}`;
}

export default function CalendarToolbar({ date, view, timeZone, calendars, calendarId, writable, onViewChange, onDateChange, onCalendarChange, onCreate, onRefresh }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" className="h-9 rounded-xl px-3 text-xs" onClick={() => onDateChange(new Date())}>Today</Button>
          <Button type="button" variant="ghost" size="icon" aria-label="Previous period" onClick={() => onDateChange(-1)}><ChevronLeft className="h-4 w-4" /></Button>
          <Button type="button" variant="ghost" size="icon" aria-label="Next period" onClick={() => onDateChange(1)}><ChevronRight className="h-4 w-4" /></Button>
          <h2 className="min-w-40 font-display text-xl">{dateLabel(view, date, timeZone)}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Calendar" value={calendarId} onChange={(event) => onCalendarChange(event.target.value)} className="h-9 max-w-48 rounded-xl border border-border/70 bg-background px-3 text-xs">
            {calendars.map((calendar) => <option key={calendar.id} value={calendar.id}>{calendar.name}{calendar.writable ? "" : " · Read only"}</option>)}
          </select>
          <Button type="button" variant="outline" size="icon" aria-label="Refresh events" onClick={onRefresh}><RefreshCw className="h-4 w-4" /></Button>
          <Button type="button" className="h-9 rounded-xl px-3 text-xs" disabled={!writable} onClick={onCreate}><Plus className="mr-1.5 h-4 w-4" />New event</Button>
        </div>
      </div>
      <div className="flex gap-1 rounded-xl bg-secondary/60 p-1" role="tablist" aria-label="Calendar view">
        {CALENDAR_VIEWS.map((option) => (
          <button key={option.value} type="button" role="tab" aria-selected={view === option.value} onClick={() => onViewChange(option.value)} className={`rounded-lg px-3 py-1.5 text-xs transition-colors ${view === option.value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}