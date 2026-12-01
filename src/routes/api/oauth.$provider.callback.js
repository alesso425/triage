import { createFileRoute } from "@tanstack/react-router";
import { getCookie } from "@tanstack/react-start/server";
import { fetchGmailAccount } from "@/lib/gmail.server";
import { markProviderConnected } from "@/lib/mail-core.server";
import {
  PROVIDER_LABELS,
  exchangeCode,
  isProvider,
  redirectUriFor,
  saveConnection,
} from "@/lib/oauth-tokens.server";
import { fetchAccount } from "@/lib/outlook.server";
import { visitorClient } from "@/lib/visitor.server";

const CLEAR_STATE = "fi_oauth_state=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax";

// Comes back from the visitor's own Google/Microsoft sign-in. The tokens land on
// this visitor's record only, so the mailbox is theirs and nobody else's.
export const Route = createFileRoute("/api/oauth/$provider/callback")({
  server: {
    handlers: {
      GET: async ({ request, params, context }) => {
        const provider = params.provider;
        const url = new URL(request.url);
        const origin = url.origin;

        const fail = (reason) =>
          new Response(null, {
            status: 302,
            headers: {
              Location: `${origin}/setup?link_error=${encodeURIComponent(provider)}&reason=${encodeURIComponent(
                String(reason).slice(0, 200)
              )}`,
              "Set-Cookie": CLEAR_STATE,
            },
          });

        if (!isProvider(provider)) return fail("Unknown mailbox type.");

        const state = url.searchParams.get("state") || "";
        if (!state || getCookie("fi_oauth_state") !== `${provider}:${state}`) {
          return fail("That sign-in link expired. Try connecting again.");
        }

        const code = url.searchParams.get("code");
        if (!code) {
          return fail(
            url.searchParams.get("error_description") ||
              url.searchParams.get("error") ||
              "The sign-in was cancelled."
          );
        }

        const base44 = visitorClient(context.getBase44());

        try {
          const tokens = await exchangeCode(provider, code, redirectUriFor(origin, provider));
          const account =
            provider === "gmail"
              ? await fetchGmailAccount(tokens.access_token).catch(() => null)
              : await fetchAccount(tokens.access_token).catch(() => null);

          await saveConnection(base44, provider, tokens, account?.email || "");
          await markProviderConnected(base44, provider);
        } catch (error) {
          return fail(error?.message || `${PROVIDER_LABELS[provider]} sign-in failed.`);
        }

        return new Response(null, {
          status: 302,
          headers: {
            Location: `${origin}/setup?linked=${provider}`,
            "Set-Cookie": CLEAR_STATE,
          },
        });
      },
    },
  },
});