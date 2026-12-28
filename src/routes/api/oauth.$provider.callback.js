import { createFileRoute } from "@tanstack/react-router";
import { deleteCookie, getCookie } from "@tanstack/react-start/server";
import { fetchGmailAccount } from "@/lib/gmail.server";
import { markProviderConnected } from "@/lib/mail-core.server";
import { getOAuthAccountIdentity } from "@/lib/oauth-identity.server";
import { fetchAccount } from "@/lib/outlook.server";
import {
  exchangeRecoveryCode,
  findWorkspaceForRecovery,
  isRecoveryOAuthConfigured,
} from "@/lib/oauth-recovery.server";
import { visitorCookieFromWorkspaceId } from "@/lib/oauth-recovery";
import { redirectResponse } from "@/lib/route-redirect";
import { setVisitorIdCookie } from "@/lib/visitor-cookie.server";
import {
  exchangeCode,
  isProvider,
  redirectUriFor,
  saveConnection,
} from "@/lib/oauth-tokens.server";
import { visitorClient } from "@/lib/visitor.server";

const STATE_COOKIE = "__Host-triage-oauth-state";
const RECOVERY_STATE_COOKIE = "__Host-triage-workspace-recovery-state";
const STATE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "lax",
  path: "/",
};

// A refused sign-in says which setting has to change, so each message names it.
function refusalMessage(provider, code) {
  const label = provider === "gmail" ? "Google" : "Microsoft";
  if (code === "org_internal") {
    return "That Google app only allows accounts inside one Google Workspace organization. Set its OAuth consent screen User type to External, then add the account you sign in with as a test user.";
  }
  if (code === "admin_policy_enforced") {
    return "Your Google Workspace administrator blocks this app. In the Admin console open Security > Access and data control > API controls > Manage App Access, add this app’s OAuth client ID and set it to Trusted.";
  }
  if (code === "unauthorized_client" || code === "invalid_client") {
    return `The ${label} OAuth client rejected this app. Check that the client ID and secret on the Secrets page belong to the same OAuth app, and that its redirect URI is registered.`;
  }
  if (code === "access_denied") {
    return `The ${label} sign-in was blocked. Add the account you sign in with as a test user on that app’s OAuth consent screen, then try again.`;
  }
  return "Mailbox sign-in was cancelled.";
}

function setupRedirect(request, { linked, error, restored, recoveryError } = {}) {
  const destination = new URL("/setup", request.url);
  if (linked) destination.searchParams.set("linked", linked);
  if (error) destination.searchParams.set("link_error", error);
  if (restored) destination.searchParams.set("restored", "1");
  if (recoveryError) destination.searchParams.set("restore_error", recoveryError);
  return redirectResponse(destination, 303);
}

export const Route = createFileRoute("/api/oauth/$provider/callback")({
  server: {
    handlers: {
      GET: async ({ request, params, context }) => {
        const { provider } = params;
        if (!isProvider(provider)) return new Response("Unknown mailbox provider.", { status: 404 });

        const url = new URL(request.url);
        const state = url.searchParams.get("state");
        const expectedRecoveryState = getCookie(RECOVERY_STATE_COOKIE);
        deleteCookie(RECOVERY_STATE_COOKIE, STATE_COOKIE_OPTIONS);
        const expectedState = getCookie(STATE_COOKIE);
        deleteCookie(STATE_COOKIE, STATE_COOKIE_OPTIONS);

        if (state && state === expectedRecoveryState) {
          if (url.searchParams.has("error")) {
            return setupRedirect(request, { recoveryError: "cancelled" });
          }

          const code = url.searchParams.get("code");
          if (!code || code.length > 4096 || !isRecoveryOAuthConfigured(provider)) {
            return setupRedirect(request, { recoveryError: "authorization_failed" });
          }

          try {
            const redirectUri = redirectUriFor(url.origin, provider);
            const tokens = await exchangeRecoveryCode(provider, code, redirectUri);
            const identity = await getOAuthAccountIdentity(provider, tokens.access_token);
            if (!identity?.subject) return setupRedirect(request, { recoveryError: "not_found" });

            const base44 = context.getBase44();
            const workspace = await findWorkspaceForRecovery(base44, provider, identity.subject);
            const visitorId = visitorCookieFromWorkspaceId(workspace?.visitor_id);
            if (!visitorId) return setupRedirect(request, { recoveryError: "not_found" });

            await setVisitorIdCookie(visitorId, base44);
            return setupRedirect(request, { restored: true });
          } catch {
            return setupRedirect(request, { recoveryError: "authorization_failed" });
          }
        }

        if (!state || state !== expectedState) {
          return setupRedirect(request, { error: "The mailbox sign-in expired. Please try again." });
        }

        const refusal = url.searchParams.get("error");
        if (refusal) {
          return setupRedirect(request, { error: refusalMessage(provider, refusal) });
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

        if (!account.email || !account.subject) {
          return setupRedirect(request, { error: "The mailbox provider did not return a verified account identity." });
        }

        const base44 = visitorClient(context.getBase44());
        await saveConnection(base44, provider, tokens, account.email, account.subject);
        await markProviderConnected(base44, provider);
        return setupRedirect(request, { linked: provider });
      },
    },
  },
});