import { createFileRoute } from "@tanstack/react-router";
import { deleteCookie, getCookie } from "@tanstack/react-start/server";
import { listProviderCalendars } from "@/lib/calendar-api.server";
import {
  calendarRedirectUriFor,
  exchangeCalendarCode,
  isCalendarOAuthConfigured,
  saveCalendarConnection,
} from "@/lib/calendar-oauth.server";
import { loadSetup } from "@/lib/mail-core.server";
import { visitorClient } from "@/lib/visitor.server";

const STATE_COOKIE = "__Host-triage-calendar-oauth-state";
const STATE_COOKIE_OPTIONS = { httpOnly: true, secure: true, sameSite: "lax", path: "/" };

function calendarRedirect(request, { connected, error } = {}) {
  const destination = new URL("/calendar", request.url);
  if (connected) destination.searchParams.set("calendar_connected", "1");
  if (error) destination.searchParams.set("calendar_error", error);
  return Response.redirect(destination, 303);
}

export const Route = createFileRoute("/api/calendar/oauth/$provider/callback")({
  server: {
    handlers: {
      GET: async ({ request, params, context }) => {
        const { provider } = params;
        if (provider !== "google" && provider !== "outlook") {
          return new Response("Unknown calendar provider.", { status: 404 });
        }

        const url = new URL(request.url);
        const state = url.searchParams.get("state");
        const expectedState = getCookie(STATE_COOKIE);
        deleteCookie(STATE_COOKIE, STATE_COOKIE_OPTIONS);
        if (!state || state !== expectedState) return calendarRedirect(request, { error: "expired" });
        if (url.searchParams.has("error")) return calendarRedirect(request, { error: "cancelled" });

        const code = url.searchParams.get("code");
        if (!code || code.length > 4096) return calendarRedirect(request, { error: "invalid_response" });
        if (!isCalendarOAuthConfigured(provider)) return calendarRedirect(request, { error: "not_configured" });

        const base44 = visitorClient(context.getBase44());
        const setup = await loadSetup(base44);
        if (setup?.calendar_provider !== provider) return calendarRedirect(request, { error: "provider" });

        let tokens;
        try {
          const redirectUri = calendarRedirectUriFor(url.origin, provider);
          tokens = await exchangeCalendarCode(provider, code, redirectUri);
          const calendars = await listProviderCalendars(provider, tokens.access_token);
          if (!calendars.length) return calendarRedirect(request, { error: "no_calendars" });
        } catch {
          return calendarRedirect(request, { error: "authorization_failed" });
        }

        await saveCalendarConnection(base44, provider, tokens);
        return calendarRedirect(request, { connected: true });
      },
    },
  },
});