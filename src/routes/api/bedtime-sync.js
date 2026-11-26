import { createFileRoute } from "@tanstack/react-router";
import { requireUserRoute } from "@/lib/auth-middleware";
import { loadSetup, runSync } from "@/lib/mail-core.server";
import { summaryFor } from "@/lib/triage-summary";

function localNow() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const pick = (type) => parts.find((part) => part.type === type)?.value || "";
  const hour = pick("hour") === "24" ? "00" : pick("hour");
  return {
    time: `${hour}:${pick("minute")}`,
    date: `${pick("year")}-${pick("month")}-${pick("day")}`,
  };
}

export const Route = createFileRoute("/api/bedtime-sync")({
  server: {
    middleware: [requireUserRoute],
    handlers: {
      POST: async ({ context }) => {
        if (context.user?.role !== "admin") {
          return Response.json({ error: "Forbidden" }, { status: 403 });
        }

        const base44 = context.getBase44();
        const setup = await loadSetup(base44);
        if (!setup?.bedtime_enabled) {
          return Response.json({ skipped: "Bedtime Triage is off" });
        }

        // The evening workflow checks in every few minutes; only the one that lands
        // on the saved time does the work.
        const now = localNow();
        if (now.time !== setup.bedtime_time) {
          return Response.json({ skipped: "Not the set time", now: now.time });
        }
        if (setup.bedtime_last_run === now.date) {
          return Response.json({ skipped: "Already ran today" });
        }

        // Marked before the work starts so an overlapping check can't repeat it.
        await base44.entities.TriageSetup.update(setup.id, { bedtime_last_run: now.date });

        const result = await runSync(base44);
        const notification = summaryFor(result);

        let notified = false;
        if (result.connected) {
          try {
            await base44.asServiceRole.integrations.Core.SendPushNotification({
              user_id: context.user.id,
              title: "Your Bedtime Triage",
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