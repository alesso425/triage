import assert from "node:assert/strict";
import test from "node:test";
import {
  calendarOAuthReturnUrl,
  createCalendarOAuthStateCookie,
  parseCalendarOAuthStateCookie,
  readCalendarOAuthContinuation,
  shouldStartCalendarOAuth,
} from "../src/lib/calendar-oauth-state.js";

const state = "e158d08a-2031-4ae5-bd44-92f710918cdb";

test("calendar OAuth state binds the allowlisted Setup or Calendar continuation", () => {
  for (const continuation of ["setup", "calendar"]) {
    const cookie = createCalendarOAuthStateCookie(state, continuation);
    assert.deepEqual(parseCalendarOAuthStateCookie(cookie), { state, continuation });
  }

  assert.equal(createCalendarOAuthStateCookie(state, "https://evil.example"), null);
  assert.equal(parseCalendarOAuthStateCookie(`${state}:https://evil.example`), null);
  assert.equal(parseCalendarOAuthStateCookie("malformed"), null);
});

test("calendar OAuth uses Calendar as the default and rejects unapproved continuations", () => {
  assert.equal(readCalendarOAuthContinuation(null), "calendar");
  assert.equal(readCalendarOAuthContinuation("setup"), "setup");
  assert.equal(readCalendarOAuthContinuation("calendar"), "calendar");
  assert.equal(readCalendarOAuthContinuation(""), null);
  assert.equal(readCalendarOAuthContinuation("https://evil.example"), null);
  assert.equal(readCalendarOAuthContinuation("//evil.example"), null);
});

test("OAuth result redirects stay local for Setup and Calendar success, cancellation, and errors", () => {
  const setupSuccess = new URL(calendarOAuthReturnUrl("https://triage.example/path", "setup", { connected: true }));
  assert.equal(setupSuccess.origin, "https://triage.example");
  assert.equal(setupSuccess.pathname, "/setup");
  assert.equal(setupSuccess.searchParams.get("calendar_connected"), "1");

  const setupCancelled = new URL(calendarOAuthReturnUrl("https://triage.example", "setup", { error: "cancelled" }));
  assert.equal(setupCancelled.pathname, "/setup");
  assert.equal(setupCancelled.searchParams.get("calendar_error"), "cancelled");

  const calendarFailure = new URL(calendarOAuthReturnUrl("https://triage.example", "calendar", { error: "authorization_failed" }));
  assert.equal(calendarFailure.pathname, "/calendar");
  assert.equal(calendarFailure.searchParams.get("calendar_error"), "authorization_failed");
  assert.throws(() => calendarOAuthReturnUrl("https://triage.example", "https://evil.example"));
});

test("only supported disconnected calendar providers start OAuth", () => {
  assert.equal(shouldStartCalendarOAuth("google", false), true);
  assert.equal(shouldStartCalendarOAuth("outlook", false), true);
  assert.equal(shouldStartCalendarOAuth("google", true), false);
  assert.equal(shouldStartCalendarOAuth("google", true, true), true);
  assert.equal(shouldStartCalendarOAuth("google", true, false, true), true);
  assert.equal(shouldStartCalendarOAuth("skip", false), false);
  assert.equal(shouldStartCalendarOAuth("other", false), false);
});