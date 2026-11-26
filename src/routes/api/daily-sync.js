import { createFileRoute } from "@tanstack/react-router";
import { requireUserRoute } from "@/lib/auth-middleware";
import { runSync } from "@/lib/mail-core.server";

function summaryFor(result) {
  if (result.needsSetup) return "Choose your folders in Setup Triage to start filing.";
  const parts = [];
  if (result.imported) {
    parts.push(`${result.imported} new message${result.imported === 1 ? "" : "s"}`);
  }
  if (result.filed) parts.push(`${result.filed} filed`);
  if (result.answered) parts.push(`${result.answered} answered`);
  if (!parts.length) parts.push("Nothing new — your inbox is clear");
  return parts.join(" · ");
}

export const Route = createFileRoute("/api/daily-sync")({
  server: {
    middleware: [requireUserRoute],
    handlers: {
      POST: async ({ context }) => {
        if (context.user?.role !== "admin") {
          return Response.json({ error: "Forbidden" }, { status: 403 });
        }

        const base44 = context.getBase44();

        // Runs as the scheduled job's creator (an app admin), so every message it
        // files belongs to them and stays visible in their own inbox views.
        const result = await runSync(base44);
        const notification = summaryFor(result);

        // The morning alert. A phone only receives it once the app is installed
        // there with notifications allowed, so a failed push never fails the sync.
        let notified = false;
        if (result.connected) {
          try {
            await base44.asServiceRole.integrations.Core.SendPushNotification({
              user_id: context.user.id,
              title: "Your Daily Triage",
              content: notification,
              action_label: "Open Triage",
              action_url: "/",
            });
            notified = true;
          } catch {
            notified = false;
          }
        }

        return Response.json({ ...result, notified, notification });
      },
    },
  },
});