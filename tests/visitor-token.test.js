import test from "node:test";
import assert from "node:assert/strict";
import { signVisitorToken, verifyVisitorToken, VISITOR_TOKEN_TTL_MS } from "../src/lib/visitor-token.js";

const SECRET = "test-signing-key";
const VISITOR = "8f14e45f-ceea-4a67-9c3d-1b2a3c4d5e6f";

test("a signed visitor token names the same visitor", async () => {
  const token = await signVisitorToken(VISITOR, SECRET);
  assert.equal(await verifyVisitorToken(token, SECRET), VISITOR);
});

test("an edited visitor id is refused instead of becoming another workspace", async () => {
  const token = await signVisitorToken(VISITOR, SECRET);
  const [, , expires, mac] = token.split(".");
  const forged = `v1.11111111-1111-4111-8111-111111111111.${expires}.${mac}`;
  assert.equal(await verifyVisitorToken(forged, SECRET), null);
});

test("a token signed with another key is refused", async () => {
  const token = await signVisitorToken(VISITOR, "someone-elses-key");
  assert.equal(await verifyVisitorToken(token, SECRET), null);
});

test("an expired token is refused", async () => {
  const issuedAt = Date.now() - VISITOR_TOKEN_TTL_MS - 1000;
  const token = await signVisitorToken(VISITOR, SECRET, issuedAt);
  assert.equal(await verifyVisitorToken(token, SECRET), null);
});

test("unsigned and malformed cookies are refused", async () => {
  for (const value of [VISITOR, "", "v1.abc", `v2.${VISITOR}.${Date.now() + 1000}.sig`]) {
    assert.equal(await verifyVisitorToken(value, SECRET), null);
  }
});