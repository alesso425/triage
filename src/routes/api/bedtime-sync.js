import { createFileRoute } from "@tanstack/react-router";
import { runSync } from "@/lib/mail-core.server";
import { localNow } from "@/lib/local-time.server";
import { summaryFor } from "@/lib/triage-summary";
import { visitorClient } from "@/lib/visitor.server";

// The evening run is per visitor: only those who turned Bedtime Triage on, at
// the time they chose, and only their own mailboxes.
export const Route = createFileRoute("/api/bedtime-sync")({
  server: {
    handlers: {
      POST: async ({ context }) => {
        const base44 = context.getBase44();
        const now = localNow();
        const page = await base44.asServiceRole.entities.TriageSetup.filter(
          { bedtime_enabled: true },
          { limit: 200 }
        );
        const setups = page?.items ?? [];
        const runs = [];

        for (const setup of setups) {
          if (!setup.visitor_id) continue;
          // The workflow checks in every few minutes; only the one that lands on
          // this visitor's saved time does the work.
          if (now.time !== (setup.bedtime_time || "21:00")) continue;
          if (setup.bedtime_last_run === now.date) continue;

          const client = visitorClient(base44, setup.visitor_id);
          // Marked before the work starts so an overlapping check can't repeat it.
          await client.asServiceRole.entities.TriageSetup.update(setup.id, {
            bedtime_last_run: now.date,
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