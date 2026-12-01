import { visitorAccessToken } from "@/lib/oauth-tokens.server";

const GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me";

export async function gmailRequest(accessToken, path, options = {}) {
  const res = await fetch(`${GMAIL}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  if (!res.ok) throw new Error(`Gmail ${res.status}: ${await res.text()}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

// The visitor's own Gmail tokens, from their own Google sign-in.
export async function getGmailConnection(base44) {
  const accessToken = await visitorAccessToken(base44, "gmail").catch(() => null);
  return accessToken ? { accessToken } : null;
}

export async function fetchGmailAccount(accessToken) {
  const profile = await gmailRequest(accessToken, "/profile");
  return { name: "", email: profile?.emailAddress || "" };
}

export async function fetchGmailLabels(accessToken) {
  const data = await gmailRequest(accessToken, "/labels");
  return (data?.labels ?? []).filter((label) => label.type === "user");
}

function headerValue(headers, name) {
  const found = (headers ?? []).find(
    (header) => header.name?.toLowerCase() === name.toLowerCase()
  );
  return found?.value || "";
}

function parseSender(value) {
  const match = String(value).match(/^(.*)<([^>]+)>$/);
  if (match) {
    const name = match[1].trim().replace(/^"|"$/g, "");
    return { name: name || match[2].trim(), email: match[2].trim() };
  }
  return { name: value || "Unknown sender", email: value || "" };
}

async function gmailMetadata(accessToken, ids) {
  const messages = [];

  for (let index = 0; index < ids.length; index += 8) {
    const batch = ids.slice(index, index + 8);
    const results = await Promise.all(
      batch.map((id) =>
        gmailRequest(
          accessToken,
          `/messages/${id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From`
        ).catch(() => null)
      )
    );
    messages.push(...results.filter(Boolean));
  }

  return messages;
}

export async function fetchGmailInboxMessages(accessToken, max = 30) {
  const list = await gmailRequest(
    accessToken,
    `/messages?maxResults=${max}&q=${encodeURIComponent("in:inbox")}`
  );
  const ids = (list?.messages ?? []).map((message) => message.id);
  return gmailMetadata(accessToken, ids);
}

// One page of mail older than `before` (epoch seconds), newest first, so the
// backfill walks further back into the inbox on every pass.
export async function fetchGmailOlderPage(accessToken, { max = 40, before = 0 } = {}) {
  const query = before ? `in:inbox before:${before}` : "in:inbox";
  const list = await gmailRequest(
    accessToken,
    `/messages?maxResults=${max}&q=${encodeURIComponent(query)}`
  );
  const ids = (list?.messages ?? []).map((message) => message.id);
  return { messages: await gmailMetadata(accessToken, ids) };
}

export async function gmailInboxTotal(accessToken) {
  const label = await gmailRequest(accessToken, "/labels/INBOX").catch(() => null);
  return Number(label?.messagesTotal || 0);
}

export async function ensureGmailLabel(accessToken, name, knownLabels) {
  const existing = (knownLabels ?? []).find(
    (label) => label.name?.toLowerCase() === name.toLowerCase()
  );
  if (existing) return existing.id;

  const created = await gmailRequest(accessToken, "/labels", {
    method: "POST",
    body: JSON.stringify({
      name,
      labelListVisibility: "labelShow",
      messageListVisibility: "show",
    }),
  });
  return created?.id ?? null;
}

export async function fileGmailMessage(accessToken, messageId, labelId) {
  return gmailRequest(accessToken, `/messages/${messageId}/modify`, {
    method: "POST",
    body: JSON.stringify({ addLabelIds: [labelId], removeLabelIds: ["INBOX"] }),
  });
}

export async function trashGmailMessage(accessToken, messageId) {
  return gmailRequest(accessToken, `/messages/${messageId}/trash`, { method: "POST" });
}

export async function untrashGmailMessage(accessToken, messageId) {
  return gmailRequest(accessToken, `/messages/${messageId}/untrash`, { method: "POST" });
}

export async function unfileGmailMessage(accessToken, messageId, labelId) {
  return gmailRequest(accessToken, `/messages/${messageId}/modify`, {
    method: "POST",
    body: JSON.stringify({ removeLabelIds: [labelId], addLabelIds: ["INBOX"] }),
  });
}

export async function threadHasSentReply(accessToken, messageId, afterMs) {
  const message = await gmailRequest(accessToken, `/messages/${messageId}?format=minimal`);
  if (!message?.threadId) return false;
  const thread = await gmailRequest(accessToken, `/threads/${message.threadId}?format=metadata`);
  return (thread?.messages ?? []).some(
    (item) =>
      (item.labelIds ?? []).includes("SENT") && Number(item.internalDate || 0) > afterMs
  );
}

export async function renameGmailLabel(accessToken, labelId, name) {
  return gmailRequest(accessToken, `/labels/${labelId}`, {
    method: "PATCH",
    body: JSON.stringify({ name }),
  });
}

export function toGmailMessageRecord(message, accountEmail, labelNames) {
  const headers = message.payload?.headers ?? [];
  const sender = parseSender(headerValue(headers, "From"));
  const labels = message.labelIds ?? [];
  const folderId = labels.find((id) => labelNames.has(id));

  return {
    external_id: `gmail:${message.id}`,
    source: "gmail",
    account_email: accountEmail,
    subject: headerValue(headers, "Subject") || "(no subject)",
    from_name: sender.name,
    from_email: sender.email,
    preview: (message.snippet || "").slice(0, 400),
    received_at: message.internalDate
      ? new Date(Number(message.internalDate)).toISOString()
      : new Date().toISOString(),
    web_link: `https://mail.google.com/mail/u/0/#all/${message.id}`,
    is_read: !labels.includes("UNREAD"),
    importance: "normal",
    needs_reply: false,
    classified: false,
    folder: folderId ? labelNames.get(folderId) : "Inbox",
    suggested_folder: "",
    summary: "",
    reason: "",
  };
}