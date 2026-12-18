import { setCookie } from "@tanstack/react-start/server";
import {
  VISITOR_COOKIE,
  VISITOR_COOKIE_OPTIONS,
  VISITOR_UUID_PATTERN,
} from "@/lib/visitor-cookie";

export function setVisitorIdCookie(visitorId) {
  if (typeof visitorId !== "string" || !VISITOR_UUID_PATTERN.test(visitorId)) {
    throw new Error("A valid visitor identity is required.");
  }
  setCookie(VISITOR_COOKIE, visitorId, VISITOR_COOKIE_OPTIONS);
}