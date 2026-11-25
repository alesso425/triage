import { createFileRoute } from "@tanstack/react-router";
import { requireUserRoute } from "@/lib/auth-middleware";
import { runSync } from "@/lib/mail-core.server";

export const Route = createFileRoute("/api/daily-sync")({
  server: {
    middleware: [requireUserRoute],
    handlers: {
      POST: async ({ context }) => {
        if (context.user?.role !== "admin") {
          return Response.json({ error: "Forbidden" }, { status: 403 });
        }

        // Runs as the scheduled job's creator (an app admin), so every message it
        // files belongs to them and stays visible in their own inbox views.
        const result = await runSync(context.getBase44());
        return Response.json(result);
      },
    },
  },
});