import { createFileRoute } from "@tanstack/react-router";
import { requireUserRoute } from "@/lib/auth-middleware";
import { dispatchDuePushReminders } from "@/lib/push-reminders.server";

export const Route = createFileRoute("/api/bedtime-sync")({
  server: {
    middleware: [requireUserRoute],
    handlers: {
      POST: async ({ context }) => {
        if (context.user?.role !== "admin") {
          return Response.json({ error: "Forbidden" }, { status: 403 });
        }
        const result = await dispatchDuePushReminders(
          context.getBase44(),
          "bedtime",
          context.user.email
        );
        return Response.json(result);
      },
    },
  },
});
