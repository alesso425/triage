import test from "node:test";
import assert from "node:assert/strict";
import { assertPublicImapHost, isPublicIpAddress } from "../src/lib/imap-target.js";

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

test("private, loopback, link-local and metadata addresses are not public", () => {
  for (const address of [
    "127.0.0.1",
    "10.1.2.3",
    "172.20.0.5",
    "192.168.1.10",
    "169.254.169.254",
    "0.0.0.0",
    "100.64.0.1",
    "224.0.0.1",
    "::1",
    "::",
    "fe80::1",
    "fd00::1",
    "::ffff:127.0.0.1",
  ]) {
    assert.equal(isPublicIpAddress(address), false, address);
  }
});

test("public addresses stay allowed", () => {
  for (const address of ["8.8.8.8", "203.0.113.20", "2606:4700:4700::1111"]) {
    assert.equal(isPublicIpAddress(address), true, address);
  }
});

test("a hostname that resolves to a private address is refused", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = stubResolver(["10.0.0.7"]);
  try {
    await assert.rejects(() => assertPublicImapHost("imap.internal.example.com"), /private address/);
  } finally {
    globalThis.fetch = original;
  }
});

test("a hostname that resolves publicly is allowed", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = stubResolver(["203.0.113.20"]);
  try {
    await assertPublicImapHost("imap.example.com");
  } finally {
    globalThis.fetch = original;
  }
});