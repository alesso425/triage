import test from "node:test";
import assert from "node:assert/strict";
import {
  CALENDAR_OAUTH_CONFIG,
  calendarAuthorizationUrl,
} from "../src/lib/calendar-oauth-config.js";

test("Google calendar consent requests only calendar event and calendar-list scopes", () => {
  const url = new URL(calendarAuthorizationUrl("google", {
    clientId: "client-id",
    redirectUri: "https://triage.example/api/calendar/oauth/google/callback",
    state: "state-value",
  }));

  assert.deepEqual(url.searchParams.get("scope").split(" "), CALENDAR_OAUTH_CONFIG.google.scopes);
  assert.ok(!url.searchParams.get("scope").includes("gmail"));
  assert.equal(url.searchParams.get("include_granted_scopes"), "false");
});

test("Outlook calendar consent requests calendar access without mailbox permissions", () => {
  const url = new URL(calendarAuthorizationUrl("outlook", {
    clientId: "client-id",
    redirectUri: "https://triage.example/api/calendar/oauth/outlook/callback",
    state: "state-value",
  }));

  assert.deepEqual(url.searchParams.get("scope").split(" "), ["offline_access", "Calendars.ReadWrite"]);
  assert.ok(!url.searchParams.get("scope").toLowerCase().includes("mail."));
});

test("unknown providers cannot produce an OAuth destination", () => {
  assert.equal(calendarAuthorizationUrl("icloud", {}), null);
});