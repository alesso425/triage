import { createFileRoute } from "@tanstack/react-router";
import { setCookie } from "@tanstack/react-start/server";
import { calendarAuthorizeUrl, calendarRedirectUriFor, isCalendarOAuthConfigured } from "@/lib/calendar-oauth.server";
import { loadSetup } from "@/lib/mail-core.server";
import { visitorClient } from "@/lib/visitor.server";

const STATE_COOKIE = "__Host-triage-calendar-oauth-state";

function calendarRedirect(request, error) {
  const destination = new URL("/calendar", request.url);
  if (error) destination.searchParams.set("calendar_error", error);
  return Response.redirect(destination, 303);
}

export const Route = createFileRoute("/api/calendar/oauth/$provider/start")({
  server: {
    handlers: {
      GET: async ({ request, params, context }) => {
        const { provider } = params;
        if (provider !== "google" && provider !== "outlook") {
          return new Response("Unknown calendar provider.", { status: 404 });
        }

        const base44 = visitorClient(context.getBase44());
        const setup = await loadSetup(base44);
        if (setup?.calendar_provider !== provider) return calendarRedirect(request, "provider");
        if (!isCalendarOAuthConfigured(provider)) return calendarRedirect(request, "not_configured");

        const state = crypto.randomUUID();
        const redirectUri = calendarRedirectUriFor(new URL(request.url).origin, provider);
        const destination = calendarAuthorizeUrl(provider, redirectUri, state);
        if (!destination) return calendarRedirect(request, "not_configured");

        setCookie(STATE_COOKIE, state, {
          httpOnly: true,
          secure: true,
          sameSite: "lax",
          path: "/",
          maxAge: 600,
        });
        return Response.redirect(destination, 302);
      },
    },
  },
});