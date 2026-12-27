import { createFileRoute } from "@tanstack/react-router";
import { setCookie } from "@tanstack/react-start/server";
import {
  isRecoveryOAuthConfigured,
  recoveryAuthorizeUrl,
} from "@/lib/oauth-recovery.server";
import { isProvider, redirectUriFor } from "@/lib/oauth-tokens.server";
import { redirectResponse } from "@/lib/route-redirect";

const STATE_COOKIE = "__Host-triage-workspace-recovery-state";

function setupRedirect(request, error) {
  const destination = new URL("/setup", request.url);
  if (error) destination.searchParams.set("restore_error", error);
  return redirectResponse(destination, 303);
}

export const Route = createFileRoute("/api/oauth/$provider/restore")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const { provider } = params;
        if (!isProvider(provider)) return new Response("Unknown mailbox provider.", { status: 404 });
        if (!isRecoveryOAuthConfigured(provider)) return setupRedirect(request, "not_configured");

        const state = crypto.randomUUID();
        const redirectUri = redirectUriFor(new URL(request.url).origin, provider);
        const destination = recoveryAuthorizeUrl(provider, redirectUri, state);
        if (!destination) return setupRedirect(request, "not_configured");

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