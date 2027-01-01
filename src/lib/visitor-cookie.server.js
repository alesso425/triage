import { setCookie } from "@tanstack/react-start/server";
import {
  VISITOR_COOKIE,
  VISITOR_COOKIE_OPTIONS,
  VISITOR_UUID_PATTERN,
} from "@/lib/visitor-cookie";
import { signVisitorToken } from "@/lib/visitor-token";
import { loadVisitorSecret } from "@/lib/visitor-token.server";

// Restoring a workspace hands the browser back its identity, signed so a later
// request can tell it apart from an edited cookie.
export async function setVisitorIdCookie(visitorId, base44) {
  if (typeof visitorId !== "string" || !VISITOR_UUID_PATTERN.test(visitorId)) {
    throw new Error("A valid visitor identity is required.");
  }
  const secret = await loadVisitorSecret(base44);
  // An unsigned cookie would never be accepted again, so recovery fails loudly
  // here instead of handing back a workspace the next request can't verify.
  if (!secret) throw new Error("The workspace key is unavailable right now.");
  setCookie(VISITOR_COOKIE, await signVisitorToken(visitorId, secret), VISITOR_COOKIE_OPTIONS);
}