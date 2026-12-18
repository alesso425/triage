import {
  createCalendarEvent as createProviderEvent,
  deleteCalendarEvent as deleteProviderEvent,
  listCalendarEvents as listProviderEvents,
  listProviderCalendars,
  updateCalendarEvent as updateProviderEvent,
} from "@/lib/calendar-api.server";
import {
  calendarAccessToken,
  hasCalendarConnection,
  isCalendarOAuthConfigured,
} from "@/lib/calendar-oauth.server";
import { loadSetup } from "@/lib/mail-core.server";
import { validateCalendarEvent, validateCalendarRange } from "@/lib/calendar-validation";
import { visitorClient } from "@/lib/visitor.server";

const SUPPORTED_PROVIDERS = new Set(["google", "outlook"]);

async function selectedProvider(base44) {
  const setup = await loadSetup(base44);
  const provider = setup?.calendar_provider || "";
  if (!SUPPORTED_PROVIDERS.has(provider)) {
    throw new Error("Choose Google Calendar or Outlook Calendar in Setup first.");
  }
  return provider;
}

async function authorizedCalendar(base44, calendarId, writable = false) {
  const provider = await selectedProvider(base44);
  const accessToken = await calendarAccessToken(base44, provider);
  if (!accessToken) throw new Error("Connect your selected calendar in Setup first.");

  const calendars = await listProviderCalendars(provider, accessToken);
  const calendar = calendars.find((item) => item.id === calendarId);
  if (!calendar) throw new Error("That calendar is not available to this visitor.");
  if (writable && !calendar.writable) throw new Error("This calendar is read-only.");
  return { provider, accessToken };
}

export const getCalendarState = async ({ context }) => {
  const base44 = visitorClient(context.getBase44());
  const setup = await loadSetup(base44);
  const provider = setup?.calendar_provider || "";
  const supported = SUPPORTED_PROVIDERS.has(provider);
  return {
    provider,
    configured: supported && isCalendarOAuthConfigured(provider),
    connected: supported && await hasCalendarConnection(base44, provider),
  };
};

export const getCalendars = async ({ context }) => {
  const base44 = visitorClient(context.getBase44());
  const provider = await selectedProvider(base44);
  const accessToken = await calendarAccessToken(base44, provider);
  if (!accessToken) throw new Error("Connect your selected calendar in Setup first.");
  return listProviderCalendars(provider, accessToken);
};

export const getCalendarEvents = async ({ data, context }) => {
  const range = validateCalendarRange(data.start, data.end);
  const base44 = visitorClient(context.getBase44());
  const { provider, accessToken } = await authorizedCalendar(base44, data.calendarId);
  return listProviderEvents(provider, accessToken, data.calendarId, range);
};

export const createCalendarEvent = async ({ data, context }) => {
  const event = validateCalendarEvent(data);
  const base44 = visitorClient(context.getBase44());
  const { provider, accessToken } = await authorizedCalendar(base44, event.calendarId, true);
  return createProviderEvent(provider, accessToken, event.calendarId, event);
};

export const updateCalendarEvent = async ({ data, context }) => {
  const { eventId, ...eventData } = data;
  const event = validateCalendarEvent(eventData);
  const base44 = visitorClient(context.getBase44());
  const { provider, accessToken } = await authorizedCalendar(base44, event.calendarId, true);
  return updateProviderEvent(provider, accessToken, event.calendarId, eventId, event);
};

export const deleteCalendarEvent = async ({ data, context }) => {
  const base44 = visitorClient(context.getBase44());
  const { provider, accessToken } = await authorizedCalendar(base44, data.calendarId, true);
  await deleteProviderEvent(provider, accessToken, data.calendarId, data.eventId);
  return { deleted: true };
};