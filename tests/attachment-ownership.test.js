import test from "node:test";
import assert from "node:assert/strict";
import { assertOwnedAttachments, recordAttachment } from "../src/lib/attachments.server.js";
import { visitorClientForStoredId } from "../src/lib/visitor.server.js";

const rows = [
  { id: "1", visitor_id: "user:alice", file_uri: "private/alice.pdf", name: "alice.pdf" },
  { id: "2", visitor_id: "user:bob", file_uri: "private/bob.pdf", name: "bob.pdf" },
];

function matches(row, filter) {
  if (filter?.$and) return filter.$and.every((part) => matches(row, part));
  return Object.entries(filter || {}).every(([key, value]) => {
    if (value && typeof value === "object" && Array.isArray(value.$in)) {
      return value.$in.includes(row[key]);
    }
    return row[key] === value;
  });
}

function fakeEntity(store) {
  return {
    filter: async (query) => ({ items: store.filter((row) => matches(row, query)) }),
    create: async (data) => {
      store.push({ id: String(store.length + 1), ...data });
      return data;
    },
  };
}

function clientFor(visitor) {
  return visitorClientForStoredId(
    { asServiceRole: { entities: { MailAttachment: fakeEntity([...rows]) } } },
    visitor
  );
}

test("a visitor can send a file they uploaded", async () => {
  const base44 = clientFor("user:alice");
  const owned = await assertOwnedAttachments(base44, [
    { file_uri: "private/alice.pdf", name: "alice.pdf" },
  ]);
  assert.equal(owned.length, 1);
});

test("another visitor's file reference is refused", async () => {
  const base44 = clientFor("user:alice");
  await assert.rejects(
    () => assertOwnedAttachments(base44, [{ file_uri: "private/bob.pdf", name: "bob.pdf" }]),
    /available/
  );
});

test("an unrecorded file reference is refused", async () => {
  const base44 = clientFor("user:alice");
  await assert.rejects(
    () => assertOwnedAttachments(base44, [{ file_uri: "private/guessed.pdf", name: "x.pdf" }]),
    /available/
  );
});

test("a new upload is recorded against the visitor who made it", async () => {
  const base44 = clientFor("user:alice");
  const saved = await recordAttachment(base44, {
    file_uri: "private/new.pdf",
    name: "new.pdf",
  });
  assert.equal(saved.visitor_id, "user:alice");
});