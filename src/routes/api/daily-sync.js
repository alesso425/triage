import { createFileRoute } from "@tanstack/react-router";
import { runSync } from "@/lib/mail-core.server";
import { localNow } from "@/lib/local-time.server";
import { summaryFor } from "@/lib/triage-summary";
import { visitorClient } from "@/lib/visitor.server";

// The morning run is per visitor: each person's own mailboxes are synced at the
// time they chose, and nobody else's are touched.
export const Route = createFileRoute("/api/daily-sync")({
  server: {
    handlers: {
      POST: async ({ context }) => {
        const base44 = context.getBase44();
        const now = localNow();
        const page = await base44.asServiceRole.entities.TriageSetup.filter({}, { limit: 200 });
        const setups = page?.items ?? [];
        const runs = [];

        for (const setup of setups) {
          if (!setup.visitor_id) continue;
          // The workflow checks in every few minutes; only the check that lands
          // on this visitor's saved time does the work.
          if (now.time !== (setup.morning_time || "07:00")) continue;
          if (setup.morning_last_run === now.date) continue;

          const client = visitorClient(base44, setup.visitor_id);
          // Marked before the work starts so an overlapping check can't repeat it.
          await client.asServiceRole.entities.TriageSetup.update(setup.id, {
            morning_last_run: now.date,
          });

          try {
            const result = await runSync(client);
            runs.push({ notification: summaryFor(result), ...result });
          } catch (error) {
            runs.push({ error: String(error?.message || error).slice(0, 160) });
          }
        }

        return Response.json({ ran: runs.length, at: now.time, runs });
      },
    },
  },
});