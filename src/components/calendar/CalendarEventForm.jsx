import { useEffect, useState } from "react";
import CalendarContactPicker from "@/components/calendar/CalendarContactPicker";
import { localDateTimeInput, localDateTimeToIso } from "@/lib/calendar-dates";

function buildForm(event, initialDate, timeZone, suggestion) {
  if (event) {
    return {
      title: event.title || "",
      allDay: Boolean(event.allDay),
      start: event.allDay ? event.start : localDateTimeInput(event.start, timeZone),
      end: event.allDay ? event.end : localDateTimeInput(event.end, timeZone),
      description: event.description || "",
      location: event.location || "",
    };
  }
  if (suggestion) {
    return {
      title: suggestion.title || "",
      allDay: Boolean(suggestion.allDay),
      start: suggestion.start || "",
      end: suggestion.end || "",
      description: suggestion.description || "",
      location: suggestion.location || "",
    };
  }
  const day = initialDate || "2000-01-01";
  return { title: "", allDay: false, start: `${day}T09:00`, end: `${day}T10:00`, description: "", location: "" };
}

export default function CalendarEventForm({ event, suggestion, initialDate, timeZone, calendarName, calendarProvider, connectionStatus, busy, error, readOnly, onSave, onDelete, onCancel }) {
  const [form, setForm] = useState(() => buildForm(event, initialDate, timeZone, suggestion));
  const [selectedContacts, setSelectedContacts] = useState([]);

  useEffect(() => {
    setForm(buildForm(event, initialDate, timeZone, suggestion));
    setSelectedContacts(event?.attendees || []);
  }, [event, initialDate, timeZone, suggestion]);

  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const toggleAllDay = (checked) => {
    setForm((current) => ({
      ...current,
      allDay: checked,
      start: checked
        ? current.start.slice(0, 10)
        : current.start ? `${current.start.slice(0, 10)}T09:00` : "",
      end: checked
        ? current.end.slice(0, 10)
        : current.end ? `${current.end.slice(0, 10)}T10:00` : "",
    }));
  };

  const submit = (submission) => {
    submission.preventDefault();
    if (readOnly) return;
    onSave({
      title: form.title,
      allDay: form.allDay,
      start: form.allDay ? form.start : localDateTimeToIso(form.start),
      end: form.allDay ? form.end : localDateTimeToIso(form.end),
      description: form.description,
      location: form.location,
      attendees: selectedContacts.map(({ email, name }) => ({ email, name: name || "" })),
      ...(event?.attendees?.length ? { notifyAttendees: true } : {}),
    });
  };

  return (
    <form onSubmit={submit} className="rounded-2xl border border-border/70 bg-secondary/20 p-4">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div><p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">{event ? "Edit event" : "New event"}</p><h2 className="mt-1 font-display text-xl">{calendarName}</h2></div>
        <button type="button" onClick={onCancel} className="text-xs text-muted-foreground hover:text-foreground">Close</button>
      </div>
      <label className="block text-xs font-medium">Title<input required maxLength={180} readOnly={readOnly} value={form.title} onChange={(change) => update("title", change.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-border/70 bg-background px-3 text-sm read-only:opacity-70" /></label>
      <label className="mt-3 flex items-center gap-2 text-xs"><input type="checkbox" disabled={readOnly} checked={form.allDay} onChange={(change) => toggleAllDay(change.target.checked)} />All-day event</label>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium">Starts<input required disabled={readOnly} type={form.allDay ? "date" : "datetime-local"} value={form.start} onChange={(change) => update("start", change.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-border/70 bg-background px-3 text-xs disabled:opacity-70" /></label>
        <label className="text-xs font-medium">Ends<input required disabled={readOnly} type={form.allDay ? "date" : "datetime-local"} value={form.end} onChange={(change) => update("end", change.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-border/70 bg-background px-3 text-xs disabled:opacity-70" /></label>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium">Location<input maxLength={500} readOnly={readOnly} value={form.location} onChange={(change) => update("location", change.target.value)} className="mt-1.5 h-10 w-full rounded-xl border border-border/70 bg-background px-3 text-sm read-only:opacity-70" /></label>
        <label className="text-xs font-medium">Description<textarea maxLength={8000} readOnly={readOnly} value={form.description} onChange={(change) => update("description", change.target.value)} className="mt-1.5 min-h-10 w-full rounded-xl border border-border/70 bg-background px-3 py-2 text-sm read-only:opacity-70" /></label>
      </div>
      <div className="mt-4">
        <CalendarContactPicker
          provider={calendarProvider}
          connectionStatus={connectionStatus}
          candidateEmails={suggestion?.candidateEmails || []}
          selectedContacts={selectedContacts}
          onChange={setSelectedContacts}
          disabled={readOnly}
        />
      </div>
      {error ? <p role="alert" className="mt-3 text-sm text-destructive">{error}</p> : null}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        {event && !readOnly ? <button type="button" disabled={busy} onClick={() => onDelete(event)} className="text-xs text-destructive disabled:opacity-50">Delete event</button> : <span />}
        <div className="flex gap-2"><button type="button" disabled={busy} onClick={onCancel} className="h-9 rounded-xl border border-border/70 px-4 text-xs">Close</button>{!readOnly ? <button type="submit" disabled={busy} className="h-9 rounded-xl bg-foreground px-4 text-xs text-background disabled:opacity-50">{busy ? "Saving…" : event ? "Save changes" : "Create event"}</button> : null}</div>
      </div>
    </form>
  );
}