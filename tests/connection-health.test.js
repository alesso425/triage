import assert from "node:assert/strict";
import test from "node:test";
import { calendarConnectionStatus, connectionStatusFromError } from "../src/lib/connection-health.js";
import { buildMailboxSetupAccounts } from "../src/lib/mailbox-setup-state.js";

const savedFolders = [
  { source: "gmail", name: "Projects", external_id: "label-projects" },
  { source: "outlook", name: "Clients", external_id: "folder-clients" },
];

test("mailbox setup keeps each account and saved folders when one connection check fails", async () => {
  const accounts = await buildMailboxSetupAccounts({
    sources: [
      {
        source: "gmail",
        label: "Gmail",
        account: { email: "alex@example.com" },
        error: "Gmail authorization expired.",
        connectionStatus: "reconnect_required",
      },
      {
        source: "outlook",
        label: "Outlook",
        account: { email: "sam@example.com" },
      },
    ],
    folders: savedFolders,
    suggestedFolders: ["Projects", "Clients", "Archive"],
    fetchProviderFolders: async (entry) => {
      if (entry.source === "gmail") throw new Error("This failed source should not be queried again.");
      return [{ id: "folder-clients", name: "Clients", count: 4 }];
    },
  });

  assert.equal(accounts.length, 2);
  assert.equal(accounts[0].connectionStatus, "reconnect_required");
  assert.deepEqual(accounts[0].existing, [{ id: "label-projects", name: "Projects", count: 0 }]);
  assert.deepEqual(accounts[0].chosen, ["Projects"]);
  assert.equal(accounts[1].connectionStatus, "connected");
  assert.deepEqual(accounts[1].chosen, ["Clients"]);
});

test("a folder API 401 marks only that mailbox lost and temporary failures stay retryable", async () => {
  const accounts = await buildMailboxSetupAccounts({
    sources: [
      { source: "gmail", label: "Gmail", account: { email: "alex@example.com" } },
      { source: "outlook", label: "Outlook", account: { email: "sam@example.com" } },
    ],
    folders: savedFolders,
    suggestedFolders: [],
    fetchProviderFolders: async (entry) => {
      if (entry.source === "gmail") throw Object.assign(new Error("Unauthorized"), { status: 401 });
      throw Object.assign(new Error("Provider unavailable"), { status: 503 });
    },
  });

  assert.equal(accounts[0].connectionStatus, "reconnect_required");
  assert.equal(accounts[1].connectionStatus, "temporarily_unavailable");
  assert.deepEqual(accounts[0].chosen, ["Projects"]);
  assert.deepEqual(accounts[1].chosen, ["Clients"]);
});

test("calendar health states distinguish healthy, missing, lost, permission, and transient links", () => {
  assert.equal(calendarConnectionStatus({ connected: false }), "not_connected");
  assert.equal(calendarConnectionStatus({ connected: true }), "connected");
  assert.equal(calendarConnectionStatus({ connected: true, permissionsRequired: true }), "permissions_required");
  assert.equal(calendarConnectionStatus({ connected: true, error: Object.assign(new Error("unauthorized"), { status: 401 }) }), "reconnect_required");
  assert.equal(calendarConnectionStatus({ connected: true, error: Object.assign(new Error("busy"), { status: 503 }) }), "temporarily_unavailable");
  assert.equal(connectionStatusFromError(new Error("AUTHENTICATIONFAILED invalid credentials")), "reconnect_required");
  assert.equal(connectionStatusFromError(Object.assign(new Error("offline"), { status: 429 })), "temporarily_unavailable");
});