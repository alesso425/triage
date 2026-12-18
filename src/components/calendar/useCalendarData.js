import { useEffect, useState } from "react";
import {
  createCalendarEvent,
  deleteCalendarEvent,
  getCalendarEvents,
  getCalendarState,
  getCalendars,
  updateCalendarEvent,
} from "@/lib/server-fns";
import { calendarRange, dateKey, moveCalendarDate } from "@/lib/calendar-dates";

export default function useCalendarData() {
  const [connection, setConnection] = useState(null);
  const [connectionLoading, setConnectionLoading] = useState(true);
  const [calendars, setCalendars] = useState([]);
  const [calendarId, setCalendarId] = useState("");
  const [date, setDate] = useState(null);
  const [todayKey, setTodayKey] = useState("");
  const [timeZone, setTimeZone] = useState("UTC");
  const [view, setView] = useState("week");
  const [events, setEvents] = useState([]);
  const [loadingCalendars, setLoadingCalendars] = useState(false);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState(null);
  const [draftKey, setDraftKey] = useState(0);
  const [reloadCalendars, setReloadCalendars] = useState(0);
  const [reloadEvents, setReloadEvents] = useState(0);

  useEffect(() => {
    let active = true;
    const now = new Date();
    setDate(now);
    setTodayKey(dateKey(now));
    setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
    getCalendarState()
      .then((state) => { if (active) setConnection(state); })
      .catch((problem) => { if (active) setError(problem?.message || "Couldn’t load calendar settings."); })
      .finally(() => { if (active) setConnectionLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!connection?.connected) {
      setCalendars([]);
      setCalendarId("");
      return undefined;
    }
    let active = true;
    setLoadingCalendars(true);
    getCalendars()
      .then((items) => {
        if (!active) return;
        setCalendars(items);
        setCalendarId((current) => items.some((item) => item.id === current)
          ? current
          : items.find((item) => item.primary)?.id || items[0]?.id || "");
      })
      .catch((problem) => { if (active) setError(problem?.message || "Couldn’t load calendars."); })
      .finally(() => { if (active) setLoadingCalendars(false); });
    return () => { active = false; };
  }, [connection?.connected, connection?.provider, reloadCalendars]);

  useEffect(() => {
    if (!connection?.connected || !calendarId || !date) return undefined;
    let active = true;
    const range = calendarRange(view, date);
    setLoadingEvents(true);
    getCalendarEvents({ data: { calendarId, start: range.start.toISOString(), end: range.end.toISOString() } })
      .then((items) => { if (active) { setEvents(items); setError(""); } })
      .catch((problem) => { if (active) setError(problem?.message || "Couldn’t load calendar events."); })
      .finally(() => { if (active) setLoadingEvents(false); });
    return () => { active = false; };
  }, [connection?.connected, calendarId, date, view, reloadEvents]);

  const changeDate = (next) => {
    setDate((current) => !current ? current : typeof next === "number" ? moveCalendarDate(current, view, next) : next);
  };

  const createDraft = (initialDate = date ? dateKey(date) : todayKey) => {
    setDraft({ initialDate });
    setDraftKey((current) => current + 1);
    setError("");
  };

  const selectEvent = (event) => {
    setDraft({ ...event, initialDate: event.start.slice(0, 10) });
    setDraftKey((current) => current + 1);
    setError("");
  };

  const saveEvent = async (data) => {
    if (!calendarId) return;
    setBusy(true);
    setError("");
    try {
      if (draft?.id) await updateCalendarEvent({ data: { ...data, calendarId, eventId: draft.id } });
      else await createCalendarEvent({ data: { ...data, calendarId } });
      setDraft(null);
      setReloadEvents((current) => current + 1);
    } catch (problem) {
      setError(problem?.message || "Couldn’t save the event.");
    } finally {
      setBusy(false);
    }
  };

  const removeEvent = async (event) => {
    if (!window.confirm(`Delete “${event.title}”?`)) return;
    setBusy(true);
    setError("");
    try {
      await deleteCalendarEvent({ data: { calendarId, eventId: event.id } });
      setDraft(null);
      setReloadEvents((current) => current + 1);
    } catch (problem) {
      setError(problem?.message || "Couldn’t delete the event.");
    } finally {
      setBusy(false);
    }
  };

  const selectedCalendar = calendars.find((calendar) => calendar.id === calendarId) || null;
  return {
    connection,
    connectionLoading,
    calendars,
    calendarId,
    selectedCalendar,
    date,
    todayKey,
    timeZone,
    view,
    events,
    loadingCalendars,
    loadingEvents,
    busy,
    error,
    draft,
    draftKey,
    setCalendarId,
    setView,
    changeDate,
    createDraft,
    selectEvent,
    saveEvent,
    removeEvent,
    closeDraft: () => { setDraft(null); setError(""); },
    refresh: () => { setError(""); setReloadEvents((current) => current + 1); setReloadCalendars((current) => current + 1); },
  };
}