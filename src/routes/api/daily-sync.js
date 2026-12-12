import { createFileRoute } from "@tanstack/react-router";
import { requireUserRoute } from "@/lib/auth-middleware";
import { dispatchDuePushReminders } from "@/lib/push-reminders.server";
import { runScheduledMailboxSync } from "@/lib/scheduled-mail-sync.server";

export const Route = createFileRoute("/api/daily-sync")({
  server: {
    middleware: [requireUserRoute],
    handlers: {
      POST: async ({ context, request }) => {
        if (context.user?.role !== "admin") {
          return Response.json({ error: "Forbidden" }, { status: 403 });
        }
        const base44 = context.getBase44();
        const appOrigin = new URL(request.url).origin;
        const [syncResult, reminderResult] = await Promise.allSettled([
          runScheduledMailboxSync(base44, `mailto:${context.user.email}`, appOrigin),
          dispatchDuePushReminders(base44, "morning", context.user.email),
        ]);
        const failures = [];
        if (syncResult.status === "rejected") {
          failures.push({ task: "mailbox-sync", error: syncResult.reason?.message || "Sync failed." });
        } else {
          failures.push(...syncResult.value.failures.map((failure) => ({
            task: "mailbox-sync",
            ...failure,
          })));
        }
        if (reminderResult.status === "rejected") {
          failures.push({
            task: "morning-reminder",
            error: reminderResult.reason?.message || "Push delivery failed.",
          });
        }
        return Response.json(
          {
            sync: syncResult.status === "fulfilled" ? syncResult.value : null,
            reminder: reminderResult.status === "fulfilled" ? reminderResult.value : null,
            failures,
          },
          { status: failures.length ? 500 : 200 }
        );
      },
    },
  },
});
