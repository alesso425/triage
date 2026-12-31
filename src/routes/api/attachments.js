import { createFileRoute } from "@tanstack/react-router";
import { recordAttachment } from "@/lib/attachments.server";
import { visitorClient } from "@/lib/visitor.server";

const MAX_BYTES = 8 * 1024 * 1024;

// The server creates the stored file and records it for this visitor in one
// step, so an attachment address is never taken from the browser.
export const Route = createFileRoute("/api/attachments")({
  server: {
    handlers: {
      POST: async ({ request, context }) => {
        let form;
        try {
          form = await request.formData();
        } catch {
          return Response.json({ error: "Choose a file to attach." }, { status: 400 });
        }
        const file = form.get("file");
        if (!(file instanceof File) || !file.size) {
          return Response.json({ error: "Choose a file to attach." }, { status: 400 });
        }
        if (file.size > MAX_BYTES) {
          return Response.json({ error: "That file is larger than 8 MB." }, { status: 413 });
        }

        const base44 = visitorClient(context.getBase44());
        const { file_uri } = await base44.asServiceRole.integrations.Core.UploadPrivateFile({
          file,
        });
        const record = await recordAttachment(base44, { file_uri, name: file.name });
        return Response.json({ file_uri: record.file_uri, name: record.name });
      },
    },
  },
});