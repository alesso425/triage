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
  const value = secret ? await signVisitorToken(visitorId, secret) : visitorId;
  setCookie(VISITOR_COOKIE, value, VISITOR_COOKIE_OPTIONS);
}