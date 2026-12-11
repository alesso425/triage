import { createFileRoute } from "@tanstack/react-router";
import { deleteCookie, getCookie } from "@tanstack/react-start/server";
import { fetchGmailAccount } from "@/lib/gmail.server";
import { markProviderConnected } from "@/lib/mail-core.server";
import { fetchAccount } from "@/lib/outlook.server";
import {
  exchangeCode,
  isProvider,
  redirectUriFor,
  saveConnection,
} from "@/lib/oauth-tokens.server";
import { visitorClient } from "@/lib/visitor.server";

const STATE_COOKIE = "__Host-triage-oauth-state";
const STATE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "lax",
  path: "/",
};

function setupRedirect(request, { linked, error } = {}) {
  const destination = new URL("/setup", request.url);
  if (linked) destination.searchParams.set("linked", linked);
  if (error) destination.searchParams.set("link_error", error);
  return Response.redirect(destination, 303);
}

export const Route = createFileRoute("/api/oauth/$provider/callback")({
  server: {
    handlers: {
      GET: async ({ request, params, context }) => {
        const { provider } = params;
        if (!isProvider(provider)) return new Response("Unknown mailbox provider.", { status: 404 });

        const url = new URL(request.url);
        const state = url.searchParams.get("state");
        const expectedState = getCookie(STATE_COOKIE);
        deleteCookie(STATE_COOKIE, STATE_COOKIE_OPTIONS);
        if (!state || state !== expectedState) {
          return setupRedirect(request, { error: "The mailbox sign-in expired. Please try again." });
        }

        if (url.searchParams.has("error")) {
          return setupRedirect(request, { error: "Mailbox sign-in was cancelled." });
        }

        const code = url.searchParams.get("code");
        if (!code || code.length > 4096) {
          return setupRedirect(request, { error: "The mailbox provider did not return a sign-in code." });
        }

        const redirectUri = redirectUriFor(url.origin, provider);
        let tokens;
        let account;
        try {
          tokens = await exchangeCode(provider, code, redirectUri);
          account =
            provider === "gmail"
              ? await fetchGmailAccount(tokens.access_token)
              : await fetchAccount(tokens.access_token);
        } catch {
          return setupRedirect(request, { error: "Couldn’t connect that mailbox. Please try again." });
        }

        if (!account.email) {
          return setupRedirect(request, { error: "The mailbox provider did not return an email address." });
        }

        const base44 = visitorClient(context.getBase44());
        await saveConnection(base44, provider, tokens, account.email);
        await markProviderConnected(base44, provider);
        return setupRedirect(request, { linked: provider });
      },
    },
  },
});