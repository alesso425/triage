import test from "node:test";
import assert from "node:assert/strict";
import {
  CALENDAR_OAUTH_CONFIG,
  calendarAuthorizationUrl,
  missingCalendarPermissions,
} from "../src/lib/calendar-oauth-config.js";

test("Google calendar consent requests calendar and contacts scopes without mailbox access", () => {
  const url = new URL(calendarAuthorizationUrl("google", {
    clientId: "client-id",
    redirectUri: "https://triage.example/api/calendar/oauth/google/callback",
    state: "state-value",
  }));

  assert.deepEqual(url.searchParams.get("scope").split(" "), CALENDAR_OAUTH_CONFIG.google.scopes);
  assert.ok(!url.searchParams.get("scope").includes("gmail"));
  assert.ok(url.searchParams.get("scope").includes("https://www.googleapis.com/auth/contacts"));
  assert.equal(url.searchParams.get("include_granted_scopes"), "false");
});

test("Outlook calendar consent requests calendar and contacts access without mailbox permissions", () => {
  const url = new URL(calendarAuthorizationUrl("outlook", {
    clientId: "client-id",
    redirectUri: "https://triage.example/api/calendar/oauth/outlook/callback",
    state: "state-value",
  }));

  assert.deepEqual(url.searchParams.get("scope").split(" "), [
    "offline_access",
    "Calendars.ReadWrite",
    "Contacts.ReadWrite",
  ]);
  assert.ok(!url.searchParams.get("scope").toLowerCase().includes("mail."));
});

test("other, skip, and unknown providers cannot produce a calendar OAuth destination", () => {
  for (const provider of ["other", "skip", "icloud"]) {
    assert.equal(calendarAuthorizationUrl(provider, {
      clientId: "client-id",
      redirectUri: `https://triage.example/api/calendar/oauth/${provider}/callback`,
      state: "state-value",
    }), null);
  }
});

test("calendar grants missing contacts permission need one update, not repeated consent", () => {
  const google = CALENDAR_OAUTH_CONFIG.google.scopes;
  const contactsScope = "https://www.googleapis.com/auth/contacts";
  const previousGoogleGrant = google.filter((scope) => scope !== contactsScope).join(" ");

  assert.deepEqual(missingCalendarPermissions("google", previousGoogleGrant), [contactsScope]);
  assert.deepEqual(missingCalendarPermissions("google", google.join(" ")), []);
  assert.deepEqual(missingCalendarPermissions("google", previousGoogleGrant, true), []);
  assert.deepEqual(missingCalendarPermissions("outlook", "Calendars.ReadWrite"), ["Contacts.ReadWrite"]);
});