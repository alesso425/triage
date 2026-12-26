import test from "node:test";
import assert from "node:assert/strict";
import {
  createCalendarEvent,
  deleteCalendarEvent,
  listCalendarEvents,
  listProviderCalendars,
  updateCalendarEvent,
} from "../src/lib/calendar-api.server.js";

function response(data, status = 200) {
  return new Response(data === null ? null : JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("lists writable Google calendars without exposing mailbox scopes", async () => {
  let request;
  const calendars = await listProviderCalendars("google", "calendar-token", async (url, options) => {
    request = { url: new URL(url), options };
    return response({ items: [
      { id: "primary", summary: "Personal", primary: true, accessRole: "owner" },
      { id: "shared", summary: "Read only", accessRole: "reader" },
    ] });
  });

  assert.equal(request.options.headers.Authorization, "Bearer calendar-token");
  assert.equal(request.url.pathname, "/calendar/v3/users/me/calendarList");
  assert.deepEqual(calendars, [
    { id: "primary", name: "Personal", primary: true, writable: true, timeZone: "" },
    { id: "shared", name: "Read only", primary: false, writable: false, timeZone: "" },
  ]);
});

test("normalizes Google date-range events and creates an all-day event with exclusive end date", async () => {
  let calls = 0;
  const fetcher = async (url, options) => {
    calls += 1;
    const requestUrl = new URL(url);
    if (calls === 1) {
      assert.equal(requestUrl.pathname, "/calendar/v3/calendars/primary/events");
      assert.equal(requestUrl.searchParams.get("singleEvents"), "true");
      assert.equal(requestUrl.searchParams.get("timeMin"), "2026-07-01T00:00:00.000Z");
      return response({ items: [{
        id: "event-1",
        summary: "Planning",
        start: { date: "2026-07-03" },
        end: { date: "2026-07-04" },
        attendees: [{ email: "guest@example.com", displayName: "Guest" }],
      }] });
    }

    assert.equal(options.method, "POST");
    assert.deepEqual(JSON.parse(options.body), {
      summary: "Holiday",
      description: "",
      location: "",
      start: { date: "2026-07-04" },
      end: { date: "2026-07-05" },
      attendees: [],
    });
    assert.equal(requestUrl.searchParams.has("sendUpdates"), false);
    return response({ id: "new-event", summary: "Holiday", start: { date: "2026-07-04" }, end: { date: "2026-07-05" } });
  };

  const events = await listCalendarEvents("google", "token", "primary", {
    start: "2026-07-01T00:00:00.000Z",
    end: "2026-08-01T00:00:00.000Z",
  }, fetcher);
  assert.deepEqual(events, [{
    id: "event-1",
    title: "Planning",
    start: "2026-07-03",
    end: "2026-07-03",
    allDay: true,
    description: "",
    location: "",
    attendees: [{ email: "guest@example.com", name: "Guest" }],
    url: "",
  }]);

  const created = await createCalendarEvent("google", "token", "primary", {
    title: "Holiday",
    allDay: true,
    start: "2026-07-04",
    end: "2026-07-04",
  }, fetcher);
  assert.equal(created.id, "new-event");
});

test("follows a bounded Google Calendar events page token", async () => {
  let calls = 0;
  const events = await listCalendarEvents("google", "token", "primary", {
    start: "2026-07-01T00:00:00.000Z",
    end: "2026-08-01T00:00:00.000Z",
  }, async (url) => {
    calls += 1;
    const requestUrl = new URL(url);
    if (calls === 1) {
      assert.equal(requestUrl.searchParams.has("pageToken"), false);
      return response({ items: [{ id: "later", start: { date: "2026-07-10" }, end: { date: "2026-07-11" } }], nextPageToken: "next-page" });
    }
    assert.equal(requestUrl.searchParams.get("pageToken"), "next-page");
    return response({ items: [{ id: "earlier", start: { date: "2026-07-02" }, end: { date: "2026-07-03" } }] });
  });

  assert.deepEqual(events.map((event) => event.id), ["earlier", "later"]);
  assert.equal(calls, 2);
});

test("lists Outlook calendars and maps timed event writes through Microsoft Graph", async () => {
  const requests = [];
  const fetcher = async (url, options) => {
    requests.push({ url: new URL(url), options });
    if (requests.length === 1) {
      return response({ value: [{ id: "cal/1", name: "Work", isDefaultCalendar: true, canEdit: true }] });
    }
    if (requests.length === 2) {
      return response({ value: [{
        id: "event/1",
        subject: "Review",
        start: { dateTime: "2026-07-03T10:00:00.0000000", timeZone: "UTC" },
        end: { dateTime: "2026-07-03T11:00:00.0000000", timeZone: "UTC" },
        isAllDay: false,
        body: { content: "Notes" },
        location: { displayName: "Office" },
        webLink: "https://outlook.office.com/event/1",
        attendees: [{ emailAddress: { address: "guest@example.com", name: "Guest" }, type: "required" }],
      }] });
    }
    return response({ id: "new-event", subject: "Planning" });
  };

  assert.deepEqual(await listProviderCalendars("outlook", "token", fetcher), [
    { id: "cal/1", name: "Work", primary: true, writable: true, timeZone: "" },
  ]);
  const events = await listCalendarEvents("outlook", "token", "cal/1", {
    start: "2026-07-01T00:00:00.000Z",
    end: "2026-08-01T00:00:00.000Z",
  }, fetcher);
  assert.equal(events[0].title, "Review");
  assert.equal(events[0].location, "Office");
  assert.deepEqual(events[0].attendees, [{ email: "guest@example.com", name: "Guest" }]);
  assert.match(requests[1].url.pathname, /calendars\/cal%2F1\/calendarView$/);
  assert.ok(requests[1].url.searchParams.get("$select").split(",").includes("attendees"));
  assert.equal(requests[1].options.headers.Prefer, 'outlook.timezone="UTC", outlook.body-content-type="text"');

  await createCalendarEvent("outlook", "token", "cal/1", {
    title: "Planning",
    start: "2026-07-03T10:00:00.000Z",
    end: "2026-07-03T11:00:00.000Z",
    allDay: false,
    description: "Agenda",
    location: "Room 1",
    attendees: [{ email: "guest@example.com", name: "Guest" }],
  }, fetcher);
  assert.equal(requests[2].options.method, "POST");
  assert.deepEqual(JSON.parse(requests[2].options.body), {
    subject: "Planning",
    body: { contentType: "text", content: "Agenda" },
    location: { displayName: "Room 1" },
    start: { dateTime: "2026-07-03T10:00:00.000Z", timeZone: "UTC" },
    end: { dateTime: "2026-07-03T11:00:00.000Z", timeZone: "UTC" },
    isAllDay: false,
    attendees: [{ emailAddress: { address: "guest@example.com", name: "Guest" }, type: "required" }],
  });

  await createCalendarEvent("outlook", "token", "cal/1", {
    title: "Holiday",
    start: "2026-07-04",
    end: "2026-07-04",
    allDay: true,
  }, fetcher);
  assert.deepEqual(JSON.parse(requests[3].options.body), {
    subject: "Holiday",
    body: { contentType: "text", content: "" },
    location: { displayName: "" },
    start: { dateTime: "2026-07-04T00:00:00.0000000", timeZone: "UTC" },
    end: { dateTime: "2026-07-05T00:00:00.0000000", timeZone: "UTC" },
    isAllDay: true,
    attendees: [],
  });
});

test("Google create and update send invitations only when attendees are present", async () => {
  const requests = [];
  const event = {
    title: "Review",
    start: "2026-07-03T10:00:00.000Z",
    end: "2026-07-03T11:00:00.000Z",
    allDay: false,
    attendees: [{ email: "guest@example.com", name: "Guest" }],
  };
  const fetcher = async (url, options) => {
    requests.push({ url: new URL(url), options });
    return response({ id: `event-${requests.length}`, summary: "Review" });
  };

  await createCalendarEvent("google", "token", "primary", event, fetcher);
  await updateCalendarEvent("google", "token", "primary", "event-1", event, fetcher);
  await updateCalendarEvent("google", "token", "primary", "event-2", {
    ...event,
    attendees: [],
  }, fetcher);
  await updateCalendarEvent("google", "token", "primary", "event-3", {
    ...event,
    attendees: [],
    notifyAttendees: true,
  }, fetcher);

  for (const request of requests.slice(0, 2)) {
    assert.equal(request.url.searchParams.get("sendUpdates"), "all");
    assert.deepEqual(JSON.parse(request.options.body).attendees, [
      { email: "guest@example.com", displayName: "Guest" },
    ]);
  }
  assert.equal(requests[2].url.searchParams.has("sendUpdates"), false);
  assert.deepEqual(JSON.parse(requests[2].options.body).attendees, []);
  assert.equal(requests[3].url.searchParams.get("sendUpdates"), "all");
});

test("updates and deletes only through the specified calendar's event route", async () => {
  const requests = [];
  const fetcher = async (url, options) => {
    requests.push({ url: new URL(url), options });
    return options.method === "DELETE" ? response(null, 204) : response({ id: "event-1" });
  };

  await updateCalendarEvent("outlook", "token", "calendar-1", "event-1", {
    title: "Updated",
    start: "2026-07-03T10:00:00.000Z",
    end: "2026-07-03T11:00:00.000Z",
    allDay: false,
  }, fetcher);
  await deleteCalendarEvent("google", "token", "primary", "event-1", fetcher);

  assert.match(requests[0].url.pathname, /me\/calendars\/calendar-1\/events\/event-1$/);
  assert.equal(requests[0].options.method, "PATCH");
  assert.match(requests[1].url.pathname, /calendars\/primary\/events\/event-1$/);
  assert.equal(requests[1].url.searchParams.get("sendUpdates"), "all");
  assert.equal(requests[1].options.method, "DELETE");
});

test("provider API failures do not expose response bodies", async () => {
  await assert.rejects(
    listProviderCalendars("google", "token", async () => response({ error: "private provider details" }, 403)),
    (error) => error.status === 403 && !error.message.includes("private provider details")
  );
});

test("calendar provider authentication and temporary failure statuses remain distinguishable", async () => {
  for (const status of [401, 429, 503]) {
    await assert.rejects(
      listProviderCalendars("google", "token", async () => response({ error: "private details" }, status)),
      (error) => error.status === status && !error.message.includes("private details")
    );
  }
});