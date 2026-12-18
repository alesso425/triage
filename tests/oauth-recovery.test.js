import test from "node:test";
import assert from "node:assert/strict";
import {
  RECOVERY_OAUTH_CONFIG,
  recoveryAuthorizationUrl,
  visitorCookieFromWorkspaceId,
  workspaceForOAuthSubject,
} from "../src/lib/oauth-recovery.js";

test("Google workspace recovery requests identity scopes without mailbox access", () => {
  const url = new URL(recoveryAuthorizationUrl("gmail", {
    clientId: "client-id",
    redirectUri: "https://triage.example/api/oauth/gmail/callback",
    state: "state-value",
  }));

  assert.deepEqual(url.searchParams.get("scope").split(" "), RECOVERY_OAUTH_CONFIG.gmail.scopes);
  assert.ok(!url.searchParams.get("scope").toLowerCase().includes("gmail"));
  assert.equal(url.searchParams.get("response_type"), "code");
  assert.equal(url.searchParams.get("state"), "state-value");
});

test("Outlook workspace recovery requests identity access without mail or calendar scopes", () => {
  const url = new URL(recoveryAuthorizationUrl("outlook", {
    clientId: "client-id",
    redirectUri: "https://triage.example/api/oauth/outlook/callback",
    state: "state-value",
  }));

  assert.deepEqual(url.searchParams.get("scope").split(" "), RECOVERY_OAUTH_CONFIG.outlook.scopes);
  const scopes = url.searchParams.get("scope").split(" ");
  assert.ok(!scopes.some((scope) => scope.toLowerCase().includes("mail.")));
  assert.ok(!scopes.some((scope) => scope.toLowerCase().includes("calendar")));
});

test("unknown providers cannot produce a recovery OAuth destination", () => {
  assert.equal(recoveryAuthorizationUrl("imap", {}), null);
});

test("workspace recovery matches the stable provider account identifier", () => {
  const match = { provider: "gmail", account_email: "Owner@Example.com", account_subject: "google-subject-1", visitor_id: "user:anonymous:550e8400-e29b-41d4-a716-446655440000" };
  const otherProvider = { ...match, provider: "outlook" };

  assert.equal(workspaceForOAuthSubject([match, otherProvider], "gmail", "google-subject-1"), match);
  assert.equal(workspaceForOAuthSubject([match], "gmail", "different-subject"), null);
  assert.equal(
    workspaceForOAuthSubject([{ ...match, account_email: "changed@example.com" }], "gmail", "google-subject-1").account_email,
    "changed@example.com"
  );
});

test("workspace recovery rejects missing or ambiguous provider identity matches", () => {
  const first = { provider: "outlook", account_subject: "microsoft-subject-1", visitor_id: "user:anonymous:550e8400-e29b-41d4-a716-446655440000" };
  const second = { ...first, visitor_id: "user:anonymous:550e8400-e29b-41d4-a716-446655440001" };

  assert.equal(workspaceForOAuthSubject([], "outlook", "microsoft-subject-1"), null);
  assert.equal(workspaceForOAuthSubject([first, second], "outlook", "microsoft-subject-1"), null);
  assert.equal(workspaceForOAuthSubject([{ ...first, account_subject: "" }], "outlook", "microsoft-subject-1"), null);
});

test("only anonymous visitor workspace IDs can be restored as visitor cookies", () => {
  assert.equal(
    visitorCookieFromWorkspaceId("user:anonymous:550e8400-e29b-41d4-a716-446655440000"),
    "550e8400-e29b-41d4-a716-446655440000"
  );
  assert.equal(visitorCookieFromWorkspaceId("user:another-user"), null);
  assert.equal(visitorCookieFromWorkspaceId("user:anonymous:not-a-uuid"), null);
});