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

  return `You are triaging a busy professional's email inbox.

For every message below decide:
- summary: one short factual sentence (max 18 words) saying what the message is about.
- importance: "high" if it affects money (invoices, receipts, statements, payments, refunds, orders), a contract, a deadline, a client, a decision, or a person waiting on them; "normal" for ordinary work mail; "low" for newsletters, marketing and automated notifications.
- needs_reply: true only if a human is genuinely waiting on a direct answer or decision from the recipient. Newsletters, receipts, FYI notes and automated notifications are false.
- reason: max 8 words explaining the flag (e.g. "Direct question, deadline Friday", "Receipt, no action").
- suggested_folder: see the rules below.

The only folders available: ${folders.join(", ")}

Rules for suggested_folder:
- Choose a folder ONLY when the message clearly belongs to that folder's specific topic, based on who sent it and what it is about.
- Never pick a folder because it is the closest or the least wrong. If nothing clearly fits, return an empty string "" and the message stays in the inbox.
- Do not match on a shared generic word. A "security alert" or sign-in notice from Google, Microsoft, Base44 or any other app is not an antivirus-scan folder, and not a folder named after a different product.
- Copy the folder name exactly as written above.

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

  if (!Array.isArray(response?.results)) {
    throw new Error("The inbox classifier returned an invalid response.");
  }
  const results = response.results;
  const byId = new Map(results.map((item) => [item.id, item]));
  // A reply that answers only some of the batch used to fail the whole call, so
  // one omitted message blocked the sorting of every other message with it. The
  // ones it did answer are kept; the rest stay unclassified and are retried.
  if (!messages.some((mail) => byId.has(mail.id))) {
    throw new Error("The inbox classifier returned no usable results.");
  }

  return messages
    .map((mail) => {
      const verdict = byId.get(mail.id);
      if (!verdict) return null;
      const suggestion = String(verdict.suggested_folder || "").trim().toLowerCase();
      const folder = folders.find((name) => name.toLowerCase() === suggestion);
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