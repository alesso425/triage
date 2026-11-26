import { createFileRoute } from "@tanstack/react-router";
import { requireUserRoute } from "@/lib/auth-middleware";
import { loadSetup, runSync } from "@/lib/mail-core.server";
import { localNow } from "@/lib/local-time.server";
import { summaryFor } from "@/lib/triage-summary";

export const Route = createFileRoute("/api/daily-sync")({
  server: {
    middleware: [requireUserRoute],
    handlers: {
      POST: async ({ context }) => {
        if (context.user?.role !== "admin") {
          return Response.json({ error: "Forbidden" }, { status: 403 });
        }

        const base44 = context.getBase44();
        const setup = await loadSetup(base44);

        // The morning workflow checks in every few minutes; only the check that
        // lands on the saved time does the work.
        const now = localNow();
        if (now.time !== (setup?.morning_time || "07:00")) {
          return Response.json({ skipped: "Not the set time", now: now.time });
        }
        if (setup?.morning_last_run === now.date) {
          return Response.json({ skipped: "Already ran today" });
        }

        // Marked before the work starts so an overlapping check can't repeat it.
        if (setup) {
          await base44.entities.TriageSetup.update(setup.id, { morning_last_run: now.date });
        }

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

        return Response.json({ ...result, notified, notification, ranAt: now.time });
      },
    },
  },
});