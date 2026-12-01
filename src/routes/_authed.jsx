import { createFileRoute, redirect } from "@tanstack/react-router";
import AppShell from "@/components/layout/AppShell";
import { getStartTarget } from "@/lib/server-fns";
import { ensureVisitorId } from "@/lib/visitor";

// There is no account sign-in: Setup Triage is the hub. Until a mailbox is
// linked and its folders are chosen, every other page sends the visitor there.
export const Route = createFileRoute("/_authed")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    // The visitor id is what ties every mailbox and message to this browser, so
    // it exists before the first server call goes out.
    ensureVisitorId();
    if (location.pathname === "/setup") return;
    const { complete, connected } = await getStartTarget();
    if (!complete || !connected) throw redirect({ to: "/setup" });
  },
  component: AppShell,
});