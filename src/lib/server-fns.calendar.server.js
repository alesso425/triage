import {
  createCalendarEvent as createProviderEvent,
  deleteCalendarEvent as deleteProviderEvent,
  listCalendarEvents as listProviderEvents,
  listProviderCalendars,
  updateCalendarEvent as updateProviderEvent,
} from "@/lib/calendar-api.server";
import {
  createProviderContact,
  listProviderContactGroups,
  listProviderContacts,
} from "@/lib/calendar-contact-api.server";
import {
  calendarAccessTokenSession,
  calendarPermissionUpdateRequired,
  hasCalendarConnection,
  isCalendarOAuthConfigured,
} from "@/lib/calendar-oauth.server";
import { loadSetup } from "@/lib/mail-core.server";
import { validateCalendarEvent, validateCalendarRange } from "@/lib/calendar-validation";
import { calendarConnectionStatus } from "@/lib/connection-health";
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

async function withCalendarToken(base44, provider, operation) {
  const session = await calendarAccessTokenSession(base44, provider);
  if (!session) throw new Error("Connect your selected calendar in Setup first.");
  return session.withRetry(operation);
}

async function withAuthorizedCalendar(base44, calendarId, writable, operation) {
  const provider = await selectedProvider(base44);
  return withCalendarToken(base44, provider, async (accessToken) => {
    const calendars = await listProviderCalendars(provider, accessToken);
    const calendar = calendars.find((item) => item.id === calendarId);
    if (!calendar) throw new Error("That calendar is not available to this visitor.");
    if (writable && !calendar.writable) throw new Error("This calendar is read-only.");
    return operation(provider, accessToken);
  });
}

export const getCalendarState = async ({ context }) => {
  const base44 = visitorClient(context.getBase44());
  const setup = await loadSetup(base44);
  const provider = setup?.calendar_provider || "";
  const supported = SUPPORTED_PROVIDERS.has(provider);
  const configured = supported && isCalendarOAuthConfigured(provider);
  const connected = supported && await hasCalendarConnection(base44, provider);
  if (!connected) {
    return {
      provider,
      configured,
      connected: false,
      connectionStatus: calendarConnectionStatus({ connected: false }),
      calendars: [],
      error: "",
    };
  }

  try {
    const session = await calendarAccessTokenSession(base44, provider);
    if (!session) {
      return {
        provider,
        configured,
        connected: false,
        connectionStatus: calendarConnectionStatus({ connected: false }),
        calendars: [],
        error: "",
      };
    }
    const calendars = await session.withRetry((accessToken) => listProviderCalendars(provider, accessToken));
    const permissionsRequired = await calendarPermissionUpdateRequired(base44, provider);
    return {
      provider,
      configured,
      connected: true,
      connectionStatus: calendarConnectionStatus({ connected: true, permissionsRequired }),
      calendars,
      error: "",
    };
  } catch (problem) {
    return {
      provider,
      configured,
      connected: true,
      connectionStatus: calendarConnectionStatus({ connected: true, error: problem }),
      calendars: [],
      error: problem?.message || "Couldn’t verify calendar access. Try again.",
    };
  }
};

export const getCalendars = async ({ context }) => {
  const base44 = visitorClient(context.getBase44());
  const provider = await selectedProvider(base44);
  return withCalendarToken(base44, provider, (accessToken) => listProviderCalendars(provider, accessToken));
};

export const getCalendarContactGroups = async ({ context }) => {
  const base44 = visitorClient(context.getBase44());
  const provider = await selectedProvider(base44);
  return withCalendarToken(base44, provider, (accessToken) => listProviderContactGroups(provider, accessToken));
};

export const getCalendarContacts = async ({ data, context }) => {
  const base44 = visitorClient(context.getBase44());
  const provider = await selectedProvider(base44);
  const groupId = data?.groupId || "";
  return withCalendarToken(base44, provider, async (accessToken) => {
    if (groupId) {
      const groups = await listProviderContactGroups(provider, accessToken);
      if (!groups.some((group) => group.id === groupId)) {
        throw new Error("That contact group or folder is not available to this visitor.");
      }
    }
    return listProviderContacts(provider, accessToken, groupId);
  });
};

export const createCalendarContact = async ({ data, context }) => {
  if (!data.confirmed) throw new Error("Confirm before creating a provider contact.");
  const base44 = visitorClient(context.getBase44());
  const provider = await selectedProvider(base44);
  return withCalendarToken(base44, provider, async (accessToken) => {
    const groups = await listProviderContactGroups(provider, accessToken);
    const group = groups.find((candidate) => candidate.id === data.groupId);
    if (!group) throw new Error("That contact group or folder is not available to this visitor.");
    if (!group.canCreate) throw new Error("Choose a writable contact group or folder before creating a contact.");

    const email = data.email.trim().toLowerCase();
    const existing = (await listProviderContacts(provider, accessToken))
      .find((contact) => contact.email.toLowerCase() === email);
    if (existing) return { contact: existing, created: false };

    const contact = await createProviderContact(provider, accessToken, {
      email,
      name: data.name || "",
      groupId: data.groupId,
    });
    return { contact, created: true };
  });
};

export const getCalendarEvents = async ({ data, context }) => {
  const range = validateCalendarRange(data.start, data.end);
  const base44 = visitorClient(context.getBase44());
  return withAuthorizedCalendar(base44, data.calendarId, false, (provider, accessToken) =>
    listProviderEvents(provider, accessToken, data.calendarId, range)
  );
};

export const createCalendarEvent = async ({ data, context }) => {
  const event = validateCalendarEvent(data);
  const base44 = visitorClient(context.getBase44());
  return withAuthorizedCalendar(base44, event.calendarId, true, (provider, accessToken) =>
    createProviderEvent(provider, accessToken, event.calendarId, event)
  );
};

export const updateCalendarEvent = async ({ data, context }) => {
  const { eventId, ...eventData } = data;
  const event = validateCalendarEvent(eventData);
  const base44 = visitorClient(context.getBase44());
  return withAuthorizedCalendar(base44, event.calendarId, true, (provider, accessToken) =>
    updateProviderEvent(provider, accessToken, event.calendarId, eventId, event)
  );
};

export const deleteCalendarEvent = async ({ data, context }) => {
  const base44 = visitorClient(context.getBase44());
  return withAuthorizedCalendar(base44, data.calendarId, true, async (provider, accessToken) => {
    await deleteProviderEvent(provider, accessToken, data.calendarId, data.eventId);
    return { deleted: true };
  });
};