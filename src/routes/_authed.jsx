import { createFileRoute, redirect } from "@tanstack/react-router";
import AppShell from "@/components/layout/AppShell";
import { AuthGateError, requireSignedIn } from "@/components/auth/AuthGate";
import { getStartTarget } from "@/lib/server-fns";

// Until a mailbox is linked and its folders are chosen, open setup first.
export const Route = createFileRoute("/_authed")({
  ssr: false,
  errorComponent: AuthGateError,
  beforeLoad: async (args) => {
    const auth = await requireSignedIn(args);
    if (args.location.pathname === "/setup") return auth;
    const { complete, connected } = await getStartTarget();
    if (!complete || !connected) throw redirect({ to: "/setup" });
    return auth;
  },
  component: AppShell,
});