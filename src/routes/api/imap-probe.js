import { createFileRoute } from "@tanstack/react-router";
import { listImapFolders } from "@/lib/imap.server";

export const Route = createFileRoute("/api/imap-probe")({
  server: {
    handlers: {
      GET: async () => {
        const results = {};
        try {
          await listImapFolders({
            host: "imap.gmail.com",
            port: 993,
            username: "not-a-real-account@example.com",
            password: "definitely-wrong",
          });
          results.login = "unexpected success";
        } catch (error) {
          results.login = String(error?.message || error).slice(0, 200);
        }
        try {
          await listImapFolders({ host: "no-such-host.invalid", port: 993, username: "x", password: "y" });
          results.host = "unexpected success";
        } catch (error) {
          results.host = String(error?.message || error).slice(0, 120);
        }
        return Response.json(results);
      },
    },
  },
});