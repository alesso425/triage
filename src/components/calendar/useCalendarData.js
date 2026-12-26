import { useCallback, useEffect, useState } from "react";
import {
  createCalendarEvent,
  deleteCalendarEvent,
  getCalendarEvents,
  getCalendarState,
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
  const [reloadEvents, setReloadEvents] = useState(0);

  const applyConnection = useCallback((state) => {
    setConnection(state);
    const items = state.calendars || [];
    setCalendars(items);
    setCalendarId((current) => items.some((item) => item.id === current)
      ? current
      : items.find((item) => item.primary)?.id || items[0]?.id || "");
    if (!state.connected || !["connected", "permissions_required"].includes(state.connectionStatus)) {
      setEvents([]);
    }
  }, []);

  const checkConnection = useCallback(async (initial = false) => {
    if (initial) setConnectionLoading(true);
    setLoadingCalendars(true);
    try {
      const state = await getCalendarState();
      applyConnection(state);
      return state;
    } catch (problem) {
      const message = problem?.message || "Couldn’t verify calendar access. Try again.";
      setConnection((current) => ({
        provider: current?.provider || "",
        configured: Boolean(current?.configured),
        connected: Boolean(current?.connected),
        connectionStatus: "temporarily_unavailable",
        calendars: [],
        error: message,
      }));
      setCalendars([]);
      setCalendarId("");
      return null;
    } finally {
      setLoadingCalendars(false);
      if (initial) setConnectionLoading(false);
    }
  }, [applyConnection]);

  useEffect(() => {
    const now = new Date();
    setDate(now);
    setTodayKey(dateKey(now));
    setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
    checkConnection(true);
  }, [checkConnection]);

  useEffect(() => {
    if (
      !connection?.connected ||
      !["connected", "permissions_required"].includes(connection.connectionStatus) ||
      !calendarId ||
      !date
    ) return undefined;
    let active = true;
    const range = calendarRange(view, date);
    setLoadingEvents(true);
    getCalendarEvents({ data: { calendarId, start: range.start.toISOString(), end: range.end.toISOString() } })
      .then((items) => { if (active) { setEvents(items); setError(""); } })
      .catch((problem) => {
        if (active) {
          setError(problem?.message || "Couldn’t load calendar events.");
          checkConnection(false);
        }
      })
      .finally(() => { if (active) setLoadingEvents(false); });
    return () => { active = false; };
  }, [connection?.connected, connection?.connectionStatus, calendarId, date, view, reloadEvents, checkConnection]);

  const changeDate = (next) => {
    setDate((current) => !current ? current : typeof next === "number" ? moveCalendarDate(current, view, next) : next);
  };

  const createDraft = (initialDate = date ? dateKey(date) : todayKey) => {
    setDraft({ initialDate });
    setDraftKey((current) => current + 1);
    setError("");
  };

  const createSuggestedDraft = useCallback((suggestion) => {
    setDraft({
      initialDate: suggestion.start?.slice(0, 10) || (date ? dateKey(date) : todayKey),
      suggestion,
    });
    setDraftKey((current) => current + 1);
    setError("");
  }, [date, todayKey]);

  const selectEvent = (event) => {
    setDraft({ ...event, initialDate: event.start.slice(0, 10) });
    setDraftKey((current) => current + 1);
    setError("");
  };

  const saveEvent = async (data) => {
    if (!calendarId) return;
    const eventData = { ...data, attendees: data.attendees || [] };
    setBusy(true);
    setError("");
    try {
      if (draft?.id) await updateCalendarEvent({ data: { ...eventData, calendarId, eventId: draft.id } });
      else await createCalendarEvent({ data: { ...eventData, calendarId } });
      setDraft(null);
      setReloadEvents((current) => current + 1);
    } catch (problem) {
      setError(problem?.message || "Couldn’t save the event.");
      checkConnection(false);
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
      checkConnection(false);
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
    createSuggestedDraft,
    selectEvent,
    saveEvent,
    removeEvent,
    closeDraft: () => { setDraft(null); setError(""); },
    retryConnection: () => { setError(""); return checkConnection(false); },
    refresh: () => { setError(""); checkConnection(false); setReloadEvents((current) => current + 1); },
  };
}