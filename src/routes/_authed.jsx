import { createFileRoute, redirect } from "@tanstack/react-router";
import AppShell from "@/components/layout/AppShell";
import { getStartTarget } from "@/lib/server-fns";

// There is no account sign-in: Setup Triage is the hub. Until a mailbox is
// linked and its folders are chosen, every other page sends the visitor there.
export const Route = createFileRoute("/_authed")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    if (location.pathname === "/setup") return;
    const { complete, connected } = await getStartTarget();
    if (!complete || !connected) throw redirect({ to: "/setup" });
  },
  component: AppShell,
});