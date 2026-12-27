import test from "node:test";
import assert from "node:assert/strict";
import { redirectResponse } from "../src/lib/route-redirect.js";

// The OAuth routes broke with "Can't modify immutable headers" because
// Response.redirect() freezes its headers and the runtime then appends the
// cookies the handler set. This keeps that from coming back.
test("a redirect keeps headers the runtime can still write to", () => {
  const response = redirectResponse("/setup?linked=gmail", 303);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("Location"), "/setup?linked=gmail");
  response.headers.append("Set-Cookie", "triage=1; Path=/");
  assert.equal(response.headers.get("Set-Cookie"), "triage=1; Path=/");
});