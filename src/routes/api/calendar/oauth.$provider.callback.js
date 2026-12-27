import { createFileRoute } from "@tanstack/react-router";
import { deleteCookie, getCookie } from "@tanstack/react-start/server";
import { listProviderCalendars } from "@/lib/calendar-api.server";
import {
  calendarOAuthReturnUrl,
  parseCalendarOAuthStateCookie,
} from "@/lib/calendar-oauth-state";
import {
  calendarRedirectUriFor,
  exchangeCalendarCode,
  isCalendarOAuthConfigured,
  saveCalendarConnection,
} from "@/lib/calendar-oauth.server";
import { loadSetup } from "@/lib/mail-core.server";
import { redirectResponse } from "@/lib/route-redirect";
import { visitorClient } from "@/lib/visitor.server";

const STATE_COOKIE = "__Host-triage-calendar-oauth-state";
const STATE_COOKIE_OPTIONS = { httpOnly: true, secure: true, sameSite: "lax", path: "/" };

function calendarRedirect(request, continuation, result = {}) {
  return redirectResponse(calendarOAuthReturnUrl(request.url, continuation, result), 303);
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
        const stateCookie = parseCalendarOAuthStateCookie(getCookie(STATE_COOKIE));
        deleteCookie(STATE_COOKIE, STATE_COOKIE_OPTIONS);
        if (!state || state !== stateCookie?.state) {
          return calendarRedirect(request, "calendar", { error: "expired" });
        }
        const continuation = stateCookie.continuation;
        if (url.searchParams.has("error")) return calendarRedirect(request, continuation, { error: "cancelled" });

        const code = url.searchParams.get("code");
        if (!code || code.length > 4096) {
          return calendarRedirect(request, continuation, { error: "invalid_response" });
        }
        if (!isCalendarOAuthConfigured(provider)) {
          return calendarRedirect(request, continuation, { error: "not_configured" });
        }

        const base44 = visitorClient(context.getBase44());
        const setup = await loadSetup(base44);
        if (setup?.calendar_provider !== provider) {
          return calendarRedirect(request, continuation, { error: "provider" });
        }

        let tokens;
        try {
          const redirectUri = calendarRedirectUriFor(url.origin, provider);
          tokens = await exchangeCalendarCode(provider, code, redirectUri);
          const calendars = await listProviderCalendars(provider, tokens.access_token);
          if (!calendars.length) {
            return calendarRedirect(request, continuation, { error: "no_calendars" });
          }
        } catch {
          return calendarRedirect(request, continuation, { error: "authorization_failed" });
        }

        await saveCalendarConnection(base44, provider, tokens);
        return calendarRedirect(request, continuation, { connected: true });
      },
    },
  },
});