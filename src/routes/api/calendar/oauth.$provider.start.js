import { createFileRoute } from "@tanstack/react-router";
import { setCookie } from "@tanstack/react-start/server";
import {
  calendarAuthorizeUrl,
  calendarPermissionUpdateRequired,
  calendarRedirectUriFor,
  hasCalendarConnection,
  isCalendarOAuthConfigured,
} from "@/lib/calendar-oauth.server";
import {
  calendarOAuthReturnUrl,
  createCalendarOAuthStateCookie,
  readCalendarOAuthContinuation,
  shouldStartCalendarOAuth,
} from "@/lib/calendar-oauth-state";
import { loadSetup } from "@/lib/mail-core.server";
import { redirectResponse } from "@/lib/route-redirect";
import { visitorClient } from "@/lib/visitor.server";

const STATE_COOKIE = "__Host-triage-calendar-oauth-state";

function calendarRedirect(request, continuation, result) {
  return redirectResponse(calendarOAuthReturnUrl(request.url, continuation, result), 303);
}

export const Route = createFileRoute("/api/calendar/oauth/$provider/start")({
  server: {
    handlers: {
      GET: async ({ request, params, context }) => {
        const { provider } = params;
        if (provider !== "google" && provider !== "outlook") {
          return new Response("Unknown calendar provider.", { status: 404 });
        }

        const url = new URL(request.url);
        const continuation = readCalendarOAuthContinuation(url.searchParams.get("continue"));
        if (!continuation) return new Response("Unsupported calendar OAuth continuation.", { status: 400 });

        const base44 = visitorClient(context.getBase44());
        const setup = await loadSetup(base44);
        if (setup?.calendar_provider !== provider) {
          return calendarRedirect(request, continuation, { error: "provider" });
        }
        const connected = await hasCalendarConnection(base44, provider);
        const permissionsRequired = connected && await calendarPermissionUpdateRequired(base44, provider);
        const reauthorize = url.searchParams.get("reauthorize") === "1";
        if (!shouldStartCalendarOAuth(provider, connected, permissionsRequired, reauthorize)) {
          return calendarRedirect(request, continuation, { connected: true });
        }
        if (!isCalendarOAuthConfigured(provider)) {
          return calendarRedirect(request, continuation, { error: "not_configured" });
        }

        const state = crypto.randomUUID();
        const redirectUri = calendarRedirectUriFor(new URL(request.url).origin, provider);
        const destination = calendarAuthorizeUrl(provider, redirectUri, state);
        if (!destination) return calendarRedirect(request, continuation, { error: "not_configured" });

        const stateCookie = createCalendarOAuthStateCookie(state, continuation);
        if (!stateCookie) return calendarRedirect(request, continuation, { error: "authorization_failed" });

        setCookie(STATE_COOKIE, stateCookie, {
          httpOnly: true,
          secure: true,
          sameSite: "lax",
          path: "/",
          maxAge: 600,
        });
        return redirectResponse(destination, 302);
      },
    },
  },
});