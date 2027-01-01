import test from "node:test";
import assert from "node:assert/strict";
import { hasCommandBreak, stripCommandLine } from "../src/lib/command-safety.js";
import { quote } from "../src/lib/imap.server.js";
import { resolvePublicAddress } from "../src/lib/imap-target.js";

function stubResolver(addresses) {
  return async () => ({
    ok: true,
    json: async () => ({
      Answer: addresses.map((address) => ({
        type: address.includes(":") ? 28 : 1,
        data: address,
      })),
    }),
  });
}

test("a quoted IMAP value cannot start a second command", () => {
  const quoted = quote("Invoices\r\nA999 DELETE \"Inbox\"");
  assert.equal(quoted.includes("\r"), false);
  assert.equal(quoted.includes("\n"), false);
  assert.equal(quoted, '"InvoicesA999 DELETE \\"Inbox\\""');
});

test("quoted values still escape quotes and backslashes", () => {
  assert.equal(quote('a"b\\c'), '"a\\"b\\\\c"');
  assert.equal(quote(null), '""');
});

test("command line values drop CR, LF and NUL only", () => {
  assert.equal(stripCommandLine("Send\u0000er\nA1\r\n"), "SenderA1");
  assert.equal(hasCommandBreak("Team\r\nClients"), true);
  assert.equal(hasCommandBreak("Team Clients"), false);
});

test("the address handed to the socket is the one that was checked", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = stubResolver(["203.0.113.20", "2606:4700:4700::1111"]);
  try {
    assert.equal(await resolvePublicAddress("imap.example.com"), "203.0.113.20");
  } finally {
    globalThis.fetch = original;
  }
});

test("a host that resolves only to private addresses never yields an address", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = stubResolver(["10.0.0.7", "169.254.169.254"]);
  try {
    await assert.rejects(() => resolvePublicAddress("rebind.example.com"), /private address/);
  } finally {
    globalThis.fetch = original;
  }
});