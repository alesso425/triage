import { createFileRoute } from "@tanstack/react-router";
import { loadSetup, runSync } from "@/lib/mail-core.server";
import { localNow } from "@/lib/local-time.server";
import { summaryFor } from "@/lib/triage-summary";

export const Route = createFileRoute("/api/daily-sync")({
  server: {
    handlers: {
      POST: async ({ context }) => {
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
          await base44.asServiceRole.entities.TriageSetup.update(setup.id, {
            morning_last_run: now.date,
          });
        }

        const result = await runSync(base44);
        return Response.json({ ...result, notification: summaryFor(result), ranAt: now.time });
      },
    },
  },
});