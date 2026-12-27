import { VISITOR_UUID_PATTERN } from "./visitor-cookie.js";

// The visitor cookie is the only thing that decides whose mailbox a request
// touches, so it travels signed: an edited or expired token is refused instead
// of being trusted as somebody else's workspace.
const VERSION = "v1";

export const VISITOR_TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 180;

const encoder = new TextEncoder();

function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function signature(secret, payload) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(String(secret)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return toBase64Url(new Uint8Array(mac));
}

function sameSignature(left, right) {
  const a = String(left || "");
  const b = String(right || "");
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) {
    difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return difference === 0;
}

export async function signVisitorToken(visitorId, secret, now = Date.now()) {
  if (!VISITOR_UUID_PATTERN.test(String(visitorId || ""))) {
    throw new Error("A valid visitor identity is required.");
  }
  const payload = `${VERSION}.${visitorId}.${now + VISITOR_TOKEN_TTL_MS}`;
  return `${payload}.${await signature(secret, payload)}`;
}

// The visitor id inside a valid token, or null for anything altered, unsigned,
// or past its expiry.
export async function verifyVisitorToken(token, secret, now = Date.now()) {
  if (!secret) return null;
  const parts = String(token || "").split(".");
  if (parts.length !== 4 || parts[0] !== VERSION) return null;

  const [, visitorId, expires, mac] = parts;
  if (!VISITOR_UUID_PATTERN.test(visitorId)) return null;

  const expiry = Number(expires);
  if (!Number.isFinite(expiry) || expiry <= now) return null;

  const expected = await signature(secret, `${VERSION}.${visitorId}.${expires}`);
  return sameSignature(mac, expected) ? visitorId : null;
}