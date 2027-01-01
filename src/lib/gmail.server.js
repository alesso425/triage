import { visitorAccessTokenSession } from "@/lib/oauth-tokens.server";
import { getOAuthAccountIdentity } from "@/lib/oauth-identity.server";
import { gmailFilterPayload } from "@/lib/mailbox-rules";
import { classifyOAuthProviderError, withOAuthApiRetry } from "@/lib/oauth-refresh";

const GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me";

export async function gmailRequest(accessToken, path, options = {}) {
  return withOAuthApiRetry(accessToken, async (token) => {
    let response;
    try {
      response = await fetch(`${GMAIL}${path}`, {
        ...options,
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          ...(options.headers || {}),
        },
      });
    } catch (error) {
      throw classifyOAuthProviderError(error, "Gmail");
    }
    if (!response.ok) {
      throw classifyOAuthProviderError(
        Object.assign(new Error(`Gmail request failed (${response.status}).`), { status: response.status }),
        "Gmail"
      );
    }
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  });
}

// The visitor's own Gmail tokens, from their own Google sign-in.
export async function getGmailConnection(base44) {
  const accessToken = await visitorAccessTokenSession(base44, "gmail");
  return accessToken ? { accessToken } : null;
}

export async function fetchGmailAccount(accessToken) {
  const [profile, identity] = await Promise.all([
    gmailRequest(accessToken, "/profile"),
    getOAuthAccountIdentity("gmail", accessToken),
  ]);
  return {
    name: "",
    email: profile?.emailAddress || "",
    subject: identity?.subject || "",
  };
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
        )
      )
    );
    messages.push(...results);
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

export async function searchGmailInboxMessages(accessToken, query, max = 50) {
  const phrase = String(query || "").replace(/[\r\n]+/g, " ").replace(/\\/g, "\\\\").replace(/"/g, '\\"').trim();
  if (!phrase) return [];
  const list = await gmailRequest(
    accessToken,
    `/messages?maxResults=${max}&q=${encodeURIComponent(`in:inbox "${phrase}"`)}`
  );
  const ids = (list?.messages ?? []).map((message) => message.id);
  return gmailMetadata(accessToken, ids);
}

export async function fetchGmailFolderMessages(accessToken, labelId, max = 30) {
  const list = await gmailRequest(
    accessToken,
    `/messages?maxResults=${max}&labelIds=${encodeURIComponent(labelId)}`
  );
  const ids = (list?.messages ?? []).map((message) => message.id);
  return gmailMetadata(accessToken, ids);
}

// One page of the inbox's history, newest first, so the backfill walks further
// back on every pass. Gmail's own page marker keeps the walk exact; `before`
// (epoch seconds) is the fallback for when that marker has expired.
export async function fetchGmailOlderPage(accessToken, { max = 40, before = 0, pageToken = "" } = {}) {
  const params = new URLSearchParams({ maxResults: String(max) });
  if (pageToken) {
    params.set("pageToken", pageToken);
  } else {
    params.set("q", before ? `in:inbox before:${before}` : "in:inbox");
  }
  const list = await gmailRequest(accessToken, `/messages?${params.toString()}`);
  const ids = (list?.messages ?? []).map((message) => message.id);
  return {
    messages: await gmailMetadata(accessToken, ids),
    nextPageToken: list?.nextPageToken || "",
  };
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

export async function archiveGmailMessage(accessToken, messageId, archiveLabelId) {
  return gmailRequest(accessToken, `/messages/${messageId}/modify`, {
    method: "POST",
    body: JSON.stringify({
      addLabelIds: archiveLabelId ? [archiveLabelId] : [],
      removeLabelIds: ["INBOX"],
    }),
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

export async function setGmailMessageReadState(accessToken, messageId, isRead) {
  return gmailRequest(accessToken, `/messages/${encodeURIComponent(messageId)}/modify`, {
    method: "POST",
    body: JSON.stringify(
      isRead ? { removeLabelIds: ["UNREAD"] } : { addLabelIds: ["UNREAD"] }
    ),
  });
}

export async function saveGmailDraft(accessToken, raw, draftId, threadId = "") {
  const message = { raw };
  if (threadId) message.threadId = threadId;
  const path = draftId
    ? `/drafts/${encodeURIComponent(draftId)}`
    : "/drafts";
  return gmailRequest(accessToken, path, {
    method: draftId ? "PUT" : "POST",
    body: JSON.stringify({ message }),
  });
}

export async function deleteGmailDraft(accessToken, draftId) {
  try {
    return await gmailRequest(accessToken, `/drafts/${encodeURIComponent(draftId)}`, {
      method: "DELETE",
    });
  } catch (error) {
    if (/\b404\b/.test(error?.message || "")) return null;
    throw error;
  }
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

export async function createGmailFilter(accessToken, matchValue, labelId) {
  const filter = await gmailRequest(accessToken, "/settings/filters", {
    method: "POST",
    body: JSON.stringify(gmailFilterPayload(matchValue, labelId)),
  });
  if (!filter?.id) throw new Error("Gmail did not return a filter ID.");
  return [filter.id];
}

export async function deleteGmailFilter(accessToken, filterId) {
  try {
    return await gmailRequest(accessToken, `/settings/filters/${encodeURIComponent(filterId)}`, {
      method: "DELETE",
    });
  } catch (error) {
    if (!/\b404\b/.test(error?.message || "")) throw error;
    return null;
  }
}

export function toGmailMessageRecord(message, accountEmail, labelNames) {
  const headers = message.payload?.headers ?? [];
  const sender = parseSender(headerValue(headers, "From"));
  const labels = message.labelIds ?? [];
  // Every inbox read asks Gmail for `in:inbox`, so a label the message already
  // carries must not decide where Triage thinks it sits: a labelled message in
  // the inbox would otherwise be recorded as already filed, disappear from the
  // inbox list and never be sorted.
  const folderId = labels.includes("INBOX") ? "" : labels.find((id) => labelNames.has(id));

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