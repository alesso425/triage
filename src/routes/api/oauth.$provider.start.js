import { createFileRoute } from "@tanstack/react-router";
import { authorizeUrl, isProvider, redirectUriFor } from "@/lib/oauth-tokens.server";

// Sends the visitor to their own provider's consent screen. The state cookie is
// what proves the callback belongs to the sign-in this browser started.
export const Route = createFileRoute("/api/oauth/$provider/start")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const provider = params.provider;
        const origin = new URL(request.url).origin;

        if (!isProvider(provider)) {
          return new Response("Unknown mailbox type", { status: 404 });
        }

        const state = crypto.randomUUID();
        const target = authorizeUrl(provider, redirectUriFor(origin, provider), state);

        if (!target) {
          const reason = encodeURIComponent(
            `${provider === "gmail" ? "Google" : "Microsoft"} OAuth client isn't configured yet.`
          );
          return new Response(null, {
            status: 302,
            headers: { Location: `${origin}/setup?link_error=${provider}&reason=${reason}` },
          });
        }

        return new Response(null, {
          status: 302,
          headers: {
            Location: target,
            "Set-Cookie": `fi_oauth_state=${provider}:${state}; Path=/; Max-Age=900; HttpOnly; SameSite=Lax`,
          },
        });
      },
    },
  },
});