import { createFileRoute } from "@tanstack/react-router";

// Disabled until OAuth state is securely bound to an authenticated owner.
export const Route = createFileRoute("/api/oauth/$provider/start")({
  server: {
    handlers: {
      GET: async () => new Response("Mailbox OAuth is temporarily unavailable.", { status: 503 }),
    },
  },
});