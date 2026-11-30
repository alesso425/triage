import { createFileRoute, redirect } from "@tanstack/react-router";
import { AuthGateError, requireSignedIn } from "@/components/auth/AuthGate";
import AppShell from "@/components/layout/AppShell";
import { getStartTarget } from "@/lib/server-fns";

export const Route = createFileRoute("/_authed")({
  ssr: false,
  beforeLoad: async (context) => {
    const auth = await requireSignedIn(context);
    // A new account has no setup record yet, so it opens on Setup Triage; a
    // returning account opens on Today with its mailbox already recognised.
    if (context.location.pathname === "/") {
      const { complete } = await getStartTarget();
      if (!complete) throw redirect({ to: "/setup" });
    }
    return auth;
  },
  errorComponent: AuthGateError,
  component: AppShell,
});