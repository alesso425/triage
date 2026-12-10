import { createFileRoute } from "@tanstack/react-router";

// Disabled until scheduler calls and mailbox ownership can be authenticated.
export const Route = createFileRoute("/api/bedtime-sync")({
  server: {
    handlers: {
      POST: async () => new Response("Bedtime sync is temporarily unavailable.", { status: 503 }),
    },
  },
});