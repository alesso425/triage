const GOOGLE_CALENDAR_API = "https://www.googleapis.com/calendar/v3";
const MICROSOFT_GRAPH_API = "https://graph.microsoft.com/v1.0";

async function requestJson(fetcher, url, accessToken, options = {}) {
  let response;
  try {
    response = await fetcher(url, {
      ...options,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {}),
      },
    });
  } catch {
    throw new Error("The calendar provider could not be reached. Try again.");
  }

  if (!response.ok) {
    throw Object.assign(new Error(`Calendar request failed (${response.status}).`), {
      status: response.status,
    });
  }

  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("The calendar provider returned an invalid response.");
  }
}

function dateOnlyOffset(value, days) {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function normalizeGoogleEvent(event) {
  const allDay = Boolean(event.start?.date);
  return {
    id: event.id,
    title: event.summary || "Untitled event",
    start: allDay ? event.start.date : event.start?.dateTime || "",
    end: allDay ? dateOnlyOffset(event.end?.date || event.start.date, -1) : event.end?.dateTime || "",
    allDay,
    description: event.description || "",
    location: event.location || "",
    attendees: (event.attendees || [])
      .filter((attendee) => !attendee.self && !attendee.organizer && attendee.email)
      .map((attendee) => ({ email: attendee.email, name: attendee.displayName || "" })),
    url: event.htmlLink || "",
  };
}

function normalizeGraphDateTime(value) {
  if (!value) return "";
  return /(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? value : `${value}Z`;
}

function normalizeGraphEvent(event) {
  const allDay = Boolean(event.isAllDay);
  const start = event.start?.dateTime || "";
  const end = event.end?.dateTime || "";
  return {
    id: event.id,
    title: event.subject || "Untitled event",
    start: allDay ? start.slice(0, 10) : normalizeGraphDateTime(start),
    end: allDay
      ? dateOnlyOffset(end.slice(0, 10) || start.slice(0, 10), -1)
      : normalizeGraphDateTime(end),
    allDay,
    description: event.body?.content || "",
    location: event.location?.displayName || "",
    attendees: (event.attendees || [])
      .filter((attendee) => attendee.emailAddress?.address)
      .map((attendee) => ({
        email: attendee.emailAddress.address,
        name: attendee.emailAddress.name || "",
      })),
    url: event.webLink || "",
  };
}

function normalizeGoogleCalendar(calendar) {
  return {
    id: calendar.id,
    name: calendar.summary || "Untitled calendar",
    primary: Boolean(calendar.primary),
    writable: calendar.accessRole === "owner" || calendar.accessRole === "writer",
    timeZone: calendar.timeZone || "",
  };
}

function normalizeGraphCalendar(calendar) {
  return {
    id: calendar.id,
    name: calendar.name || "Untitled calendar",
    primary: Boolean(calendar.isDefaultCalendar),
    writable: Boolean(calendar.canEdit),
    timeZone: calendar.timeZone || "",
  };
}

function requireProvider(provider) {
  if (provider !== "google" && provider !== "outlook") {
    throw new Error("Unsupported calendar provider.");
  }
}

export async function listProviderCalendars(provider, accessToken, fetcher = fetch) {
  requireProvider(provider);
  if (provider === "google") {
    const url = new URL(`${GOOGLE_CALENDAR_API}/users/me/calendarList`);
    url.searchParams.set("maxResults", "250");
    url.searchParams.set("minAccessRole", "reader");
    const data = await requestJson(fetcher, url, accessToken);
    return (data?.items || []).map(normalizeGoogleCalendar);
  }

  const url = new URL(`${MICROSOFT_GRAPH_API}/me/calendars`);
  url.searchParams.set("$top", "250");
  url.searchParams.set("$select", "id,name,isDefaultCalendar,canEdit,timeZone");
  const data = await requestJson(fetcher, url, accessToken);
  return (data?.value || []).map(normalizeGraphCalendar);
}

export async function listCalendarEvents(provider, accessToken, calendarId, range, fetcher = fetch) {
  requireProvider(provider);
  const encodedCalendarId = encodeURIComponent(calendarId);
  let url;
  let headers = {};
  if (provider === "google") {
    url = new URL(`${GOOGLE_CALENDAR_API}/calendars/${encodedCalendarId}/events`);
    url.searchParams.set("timeMin", range.start);
    url.searchParams.set("timeMax", range.end);
    url.searchParams.set("singleEvents", "true");
    url.searchParams.set("orderBy", "startTime");
    url.searchParams.set("maxResults", "250");
  } else {
    url = new URL(`${MICROSOFT_GRAPH_API}/me/calendars/${encodedCalendarId}/calendarView`);
    url.searchParams.set("startDateTime", range.start);
    url.searchParams.set("endDateTime", range.end);
    url.searchParams.set("$top", "250");
    url.searchParams.set("$select", "id,subject,start,end,isAllDay,body,location,webLink,attendees");
    headers = { Prefer: 'outlook.timezone="UTC", outlook.body-content-type="text"' };
  }

  const events = [];
  const seenPages = new Set();
  let pageUrl = url;
  for (let page = 0; page < 5 && pageUrl; page += 1) {
    const pageKey = pageUrl.toString();
    if (seenPages.has(pageKey)) break;
    seenPages.add(pageKey);
    const data = await requestJson(fetcher, pageUrl, accessToken, { headers });
    const values = provider === "google" ? data?.items || [] : data?.value || [];
    events.push(...values
      .map(provider === "google" ? normalizeGoogleEvent : normalizeGraphEvent)
      .filter((event) => event.id && event.start && event.end));

    if (provider === "google" && data?.nextPageToken) {
      pageUrl = new URL(url);
      pageUrl.searchParams.set("pageToken", data.nextPageToken);
    } else if (provider === "outlook" && data?.["@odata.nextLink"]) {
      const nextUrl = new URL(data["@odata.nextLink"]);
      if (nextUrl.origin !== MICROSOFT_GRAPH_API.replace(/\/v1\.0$/, "") || nextUrl.pathname !== url.pathname) {
        throw new Error("The calendar provider returned an invalid page link.");
      }
      pageUrl = nextUrl;
    } else {
      pageUrl = null;
    }
  }
  return events.sort((left, right) => left.start.localeCompare(right.start));
}

function googleEventBody(event) {
  const start = event.allDay ? event.start : new Date(event.start).toISOString();
  const end = event.allDay ? dateOnlyOffset(event.end, 1) : new Date(event.end).toISOString();
  return {
    summary: event.title,
    description: event.description || "",
    location: event.location || "",
    start: event.allDay ? { date: start } : { dateTime: start },
    end: event.allDay ? { date: end } : { dateTime: end },
    attendees: (event.attendees || []).map((attendee) => ({
      email: attendee.email,
      ...(attendee.name ? { displayName: attendee.name } : {}),
    })),
  };
}

function graphEventBody(event) {
  const start = event.allDay
    ? `${event.start}T00:00:00.0000000`
    : new Date(event.start).toISOString();
  const endDate = event.allDay ? dateOnlyOffset(event.end, 1) : "";
  const end = event.allDay
    ? `${endDate}T00:00:00.0000000`
    : new Date(event.end).toISOString();
  return {
    subject: event.title,
    body: { contentType: "text", content: event.description || "" },
    location: { displayName: event.location || "" },
    start: { dateTime: start, timeZone: "UTC" },
    end: { dateTime: end, timeZone: "UTC" },
    isAllDay: Boolean(event.allDay),
    attendees: (event.attendees || []).map((attendee) => ({
      emailAddress: {
        address: attendee.email,
        ...(attendee.name ? { name: attendee.name } : {}),
      },
      type: "required",
    })),
  };
}

function eventBody(provider, event) {
  return provider === "google" ? googleEventBody(event) : graphEventBody(event);
}

function eventUrl(provider, calendarId, eventId = "") {
  const encodedCalendarId = encodeURIComponent(calendarId);
  if (provider === "google") {
    return `${GOOGLE_CALENDAR_API}/calendars/${encodedCalendarId}/events${eventId ? `/${encodeURIComponent(eventId)}` : ""}`;
  }
  return `${MICROSOFT_GRAPH_API}/me/calendars/${encodedCalendarId}/events${eventId ? `/${encodeURIComponent(eventId)}` : ""}`;
}

export async function createCalendarEvent(provider, accessToken, calendarId, event, fetcher = fetch) {
  requireProvider(provider);
  const url = new URL(eventUrl(provider, calendarId));
  if (provider === "google" && event.attendees?.length) url.searchParams.set("sendUpdates", "all");
  const data = await requestJson(fetcher, url, accessToken, {
    method: "POST",
    body: JSON.stringify(eventBody(provider, event)),
  });
  return provider === "google" ? normalizeGoogleEvent(data || {}) : normalizeGraphEvent(data || {});
}

export async function updateCalendarEvent(provider, accessToken, calendarId, eventId, event, fetcher = fetch) {
  requireProvider(provider);
  const url = new URL(eventUrl(provider, calendarId, eventId));
  if (provider === "google" && (event.attendees?.length || event.notifyAttendees)) {
    url.searchParams.set("sendUpdates", "all");
  }
  const data = await requestJson(fetcher, url, accessToken, {
    method: "PATCH",
    body: JSON.stringify(eventBody(provider, event)),
  });
  return provider === "google" ? normalizeGoogleEvent(data || {}) : normalizeGraphEvent(data || {});
}

export async function deleteCalendarEvent(provider, accessToken, calendarId, eventId, fetcher = fetch) {
  requireProvider(provider);
  const url = new URL(eventUrl(provider, calendarId, eventId));
  const options = { method: "DELETE" };
  if (provider === "google") url.searchParams.set("sendUpdates", "all");
  await requestJson(fetcher, url, accessToken, options);
}