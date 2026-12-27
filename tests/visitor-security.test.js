import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  visitorClient,
  visitorClientForStoredId,
} from "../src/lib/visitor.server.js";

test("scopes record operations to the authenticated owner", async () => {
  const rows = [
    { id: "a", visitor_id: "user:alice" },
    { id: "b", visitor_id: "user:bob" },
    { id: "legacy", visitor_id: "alice" },
  ];
  const calls = [];
  const entity = {
    filter: async (query) => ({ items: rows.filter((row) => {
      const clauses = query.$and || [query];
      return clauses.every((clause) => Object.entries(clause).every(([key, value]) => row[key] === value));
    }) }),
    update: async (...args) => calls.push(args),
    delete: async (...args) => calls.push(args),
    updateMany: async (query) => ({ updated: Number(rows.some((row) => row.id === query.id && row.visitor_id === query.visitor_id)) }),
    deleteMany: async (query) => ({ deleted: Number(rows.some((row) => row.id === query.id && row.visitor_id === query.visitor_id)) }),
    create: async (data) => data,
  };
  const client = visitorClient({ authenticatedOwnerId: "alice", asServiceRole: { entities: { MailMessage: entity } } });
  const messages = client.asServiceRole.entities.MailMessage;
  assert.equal((await messages.get("a")).id, "a");
  await assert.rejects(messages.get("b"), { status: 404 });
  await assert.rejects(messages.delete("legacy"), { status: 404 });
  await assert.rejects(messages.update("b", { subject: "x" }), { status: 404 });
  await assert.rejects(messages.update("a", { visitor_id: "user:bob" }));
  assert.deepEqual(calls, []);
  assert.equal((await messages.create({ visitor_id: "user:bob" })).visitor_id, "user:alice");
});

test("rejects missing authenticated identity", () => {
  assert.throws(() => visitorClient({}), /Authenticated owner required/);
});

test("scheduled visitor clients remain scoped to the stored workspace identity", async () => {
  let query;
  const entity = {
    filter: async (value) => {
      query = value;
      return { items: [] };
    },
  };
  const client = visitorClientForStoredId(
    { asServiceRole: { entities: { MailMessage: entity } } },
    "user:anonymous:550e8400-e29b-41d4-a716-446655440000"
  );
  await client.asServiceRole.entities.MailMessage.filter({ source: "gmail" });
  assert.deepEqual(query, {
    $and: [
      { source: "gmail" },
      { visitor_id: "user:anonymous:550e8400-e29b-41d4-a716-446655440000" },
    ],
  });
  assert.throws(
    () => visitorClientForStoredId({}, "another-user"),
    /valid stored visitor identity/
  );
});

test("single-record updates recheck ownership at mutation time", async () => {
  let owner = "user:alice";
  const entity = {
    filter: async () => ({ items: [{ id: "a", visitor_id: owner }] }),
    updateMany: async (query) => {
      owner = "user:bob";
      return { updated: Number(query.id === "a" && query.visitor_id === owner) };
    },
    update: async () => { throw new Error("unsafe update"); },
  };
  const messages = visitorClient({ authenticatedOwnerId: "alice", asServiceRole: { entities: { MailMessage: entity } } }).asServiceRole.entities.MailMessage;
  await assert.rejects(messages.update("a", { subject: "x" }), { status: 404 });
});

test("ownership cannot be changed through update operators or dotted paths", async () => {
  const entity = { updateMany: async () => { throw new Error("unsafe write"); } };
  const messages = visitorClient({ authenticatedOwnerId: "alice", asServiceRole: { entities: { MailMessage: entity } } }).asServiceRole.entities.MailMessage;
  assert.throws(() => messages.updateMany({}, { $rename: { subject: "visitor_id" } }), /ownership/);
  assert.throws(() => messages.updateMany({}, { $set: { "visitor_id.x": "bob" } }), /ownership/);
});

test("private record and credential entities deny app users every direct operation", async () => {
  const expected = {
    "MailMessage": "editor",
    "MailFolder": "editor",
    "FolderRule": "editor",
    "MailTrash": "editor",
    "MailDraft": "editor",
    "MailBackfill": "editor",
    "MailAccount": "editor",
    "MailAttachment": "editor",
    "TriageSetup": "editor",
    "PushSubscription": "editor",
    "MailWebhookSubscription": "editor",
    // Tokens and credentials stay with the app owner: the server reads them
    // through the service role, never the browser.
    "MailCredential": "admin",
    "MailOAuthToken": "admin",
    "CalendarOAuthToken": "admin",
    "VisitorKey": "admin",
    "UsageEvent": "admin",
  };
  for (const [name, role] of Object.entries(expected)) {
    const schema = JSON.parse(await readFile(new URL(`../base44/entities/${name}.jsonc`, import.meta.url), "utf8"));
    const condition = role === "admin"
      ? { user_condition: { role: "admin" } }
      : { user_condition: { collaborator_role: "editor" } };
    for (const operation of ["read", "create", "update", "delete"]) {
      assert.deepEqual(schema.rls[operation], condition, `${name}.${operation}`);
    }
  }
});

test("calendar OAuth tokens are isolated to the current visitor", async () => {
  const rows = [
    { id: "alice-calendar", visitor_id: "user:alice", provider: "google" },
    { id: "bob-calendar", visitor_id: "user:bob", provider: "google" },
  ];
  const entity = {
    filter: async (query) => {
      const matches = (row, filter) => filter?.$and
        ? filter.$and.every((part) => matches(row, part))
        : Object.entries(filter || {}).every(([key, value]) => row[key] === value);
      return { items: rows.filter((row) => matches(row, query)) };
    },
    create: async (data) => data,
  };
  const tokens = visitorClientForStoredId(
    { asServiceRole: { entities: { CalendarOAuthToken: entity } } },
    "user:alice"
  ).asServiceRole.entities.CalendarOAuthToken;

  assert.equal((await tokens.filter({ provider: "google" })).items.length, 1);
  assert.equal((await tokens.get("alice-calendar")).visitor_id, "user:alice");
  await assert.rejects(tokens.get("bob-calendar"), { status: 404 });
  assert.equal((await tokens.create({ provider: "outlook" })).visitor_id, "user:alice");
});