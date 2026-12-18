import test from "node:test";
import assert from "node:assert/strict";
import { normalizeImapConnectionTarget } from "../src/lib/imap-target.js";

test("accepts a DNS hostname only on the implemented secure IMAP port", () => {
  assert.deepEqual(normalizeImapConnectionTarget(" IMAP.Mail.Yahoo.com ", "993"), {
    host: "imap.mail.yahoo.com",
    port: 993,
  });
});

test("rejects local, reserved, and IP-literal IMAP targets", () => {
  for (const host of [
    "localhost",
    "mail.localhost",
    "metadata.google.internal",
    "printer.lan",
    "mail.example",
    "127.0.0.1",
    "[::1]",
  ]) {
    assert.throws(() => normalizeImapConnectionTarget(host, 993));
  }
});

test("rejects ports other than TLS IMAP instead of allowing arbitrary TCP access", () => {
  for (const port of [25, 143, 443, 8080, 65535]) {
    assert.throws(
      () => normalizeImapConnectionTarget("imap.example.com", port),
      /port 993/
    );
  }
});