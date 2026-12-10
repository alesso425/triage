import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { visitorClient } from "../src/lib/visitor.server.js";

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

test("mail entity rules deny app users every direct operation", async () => {
  for (const name of ["MailMessage", "MailFolder", "FolderRule", "MailTrash", "MailBackfill", "MailAccount", "MailCredential", "MailOAuthToken", "TriageSetup"]) {
    const schema = JSON.parse(await readFile(new URL(`../base44/entities/${name}.jsonc`, import.meta.url), "utf8"));
    for (const operation of ["read", "create", "update", "delete"]) {
      assert.deepEqual(schema.rls[operation], { user_condition: { collaborator_role: "editor" } }, `${name}.${operation}`);
    }
  }
});