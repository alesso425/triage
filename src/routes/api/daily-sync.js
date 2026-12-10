import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/daily-sync")({
  server: {
    handlers: {
      POST: () => Response.json({ error: "Daily sync is unavailable" }, { status: 410 }),
    },
  },
});