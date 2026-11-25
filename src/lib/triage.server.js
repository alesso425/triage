const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    results: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          summary: { type: "string" },
          importance: { type: "string", enum: ["high", "normal", "low"] },
          needs_reply: { type: "boolean" },
          reason: { type: "string" },
          suggested_folder: { type: "string" },
        },
        required: ["id", "summary", "importance", "needs_reply", "reason", "suggested_folder"],
      },
    },
  },
  required: ["results"],
};

function buildPrompt(messages, folders) {
  const payload = messages.map((mail) => ({
    id: mail.id,
    from: `${mail.from_name} <${mail.from_email}>`,
    subject: mail.subject,
    received: mail.received_at,
    preview: (mail.preview || "").slice(0, 320),
  }));

  return `You are triaging a busy professional's Outlook inbox.

For every message below decide:
- summary: one short factual sentence (max 18 words) saying what the message is about.
- importance: "high" if it affects money, contracts, a deadline, a client, a decision or a person waiting on them; "normal" for ordinary work mail; "low" for newsletters, receipts, marketing, notifications.
- needs_reply: true only if a human is genuinely waiting on a direct answer or decision from the recipient. Newsletters, receipts, FYI notes and automated notifications are false.
- reason: max 8 words explaining the flag (e.g. "Direct question, deadline Friday", "Receipt, no action").
- suggested_folder: choose exactly one folder name from this list, based only on the message content: ${folders.join(", ")}.

Reply with JSON only, one entry per message, keeping the same ids.

Messages:
${JSON.stringify(payload)}`;
}

export async function classifyMessages(base44, messages, folders) {
  if (!messages.length) return [];

  const response = await base44.asServiceRole.integrations.Core.InvokeLLM({
    prompt: buildPrompt(messages, folders),
    response_json_schema: RESPONSE_SCHEMA,
  });

  const results = Array.isArray(response?.results) ? response.results : [];
  const byId = new Map(results.map((item) => [item.id, item]));

  return messages
    .map((mail) => {
      const verdict = byId.get(mail.id);
      if (!verdict) return null;
      const folder = folders.find(
        (name) => name.toLowerCase() === String(verdict.suggested_folder || "").toLowerCase()
      );
      return {
        id: mail.id,
        summary: String(verdict.summary || "").slice(0, 240),
        importance: ["high", "normal", "low"].includes(verdict.importance)
          ? verdict.importance
          : "normal",
        needs_reply: Boolean(verdict.needs_reply),
        reason: String(verdict.reason || "").slice(0, 90),
        suggested_folder: folder || "",
        classified: true,
      };
    })
    .filter(Boolean);
}