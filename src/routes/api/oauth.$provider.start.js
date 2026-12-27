import { createFileRoute } from "@tanstack/react-router";
import { setCookie } from "@tanstack/react-start/server";
import {
  authorizeUrl,
  isProvider,
  redirectUriFor,
} from "@/lib/oauth-tokens.server";
import { redirectResponse } from "@/lib/route-redirect";

const STATE_COOKIE = "__Host-triage-oauth-state";

export const Route = createFileRoute("/api/oauth/$provider/start")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const { provider } = params;
        if (!isProvider(provider)) return new Response("Unknown mailbox provider.", { status: 404 });

        const state = crypto.randomUUID();
        const redirectUri = redirectUriFor(new URL(request.url).origin, provider);
        const destination = authorizeUrl(provider, redirectUri, state);
        if (!destination) {
          const setup = new URL("/setup", request.url);
          setup.searchParams.set("link_error", "Configure the mailbox OAuth credentials first.");
          return redirectResponse(setup, 303);
        }

        setCookie(STATE_COOKIE, state, {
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