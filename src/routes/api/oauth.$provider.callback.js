import { createFileRoute } from "@tanstack/react-router";

// Reject callbacks until OAuth state is securely bound to an authenticated owner.
export const Route = createFileRoute("/api/oauth/$provider/callback")({
  server: {
    handlers: {
      GET: async () => new Response("Mailbox OAuth is temporarily unavailable.", { status: 503 }),
    },
  },
});