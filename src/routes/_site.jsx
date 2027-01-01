import { createFileRoute, redirect } from "@tanstack/react-router";
import AppShell from "@/components/layout/AppShell";
import { getStartTarget } from "@/lib/server-fns";
import { resolveStartTarget } from "@/lib/start-target-cache";

// Setup is the app's entry point until a mailbox is linked and its folders are chosen.
export const Route = createFileRoute("/_site")({
  ssr: false,
  beforeLoad: async (args) => {
    if (args.location.pathname === "/setup") return;
    const { complete, connected } = await resolveStartTarget(getStartTarget);
    if (!complete || !connected) throw redirect({ to: "/setup" });
  },
  component: AppShell,
});