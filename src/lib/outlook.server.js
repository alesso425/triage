import { visitorAccessToken } from "@/lib/oauth-tokens.server";

const GRAPH = "https://graph.microsoft.com/v1.0";

export async function graphRequest(accessToken, path, options = {}) {
  const res = await fetch(`${GRAPH}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  if (!res.ok) throw new Error(`Graph ${res.status}: ${await res.text()}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

// The visitor's own Outlook tokens, from their own Microsoft sign-in.
export async function getOutlookConnection(base44) {
  const accessToken = await visitorAccessToken(base44, "outlook").catch(() => null);
  return accessToken ? { accessToken } : null;
}

const MESSAGE_SELECT =
  "id,subject,from,receivedDateTime,bodyPreview,importance,isRead,webLink,parentFolderId";

export async function fetchInboxMessages(accessToken, top = 40) {
  const data = await graphRequest(
    accessToken,
    `/me/mailFolders/inbox/messages?$top=${top}&$select=${MESSAGE_SELECT}&$orderby=receivedDateTime desc`
  );
  return data?.value ?? [];
}

// One page of mail older than `before` (ISO timestamp), newest first, so the
// backfill walks further back into the inbox on every pass.
export async function fetchInboxOlderPage(accessToken, { top = 40, before = "" } = {}) {
  const filter = before
    ? `&$filter=${encodeURIComponent(`receivedDateTime lt ${before}`)}`
    : "";
  const data = await graphRequest(
    accessToken,
    `/me/mailFolders/inbox/messages?$top=${top}&$select=${MESSAGE_SELECT}&$orderby=receivedDateTime desc${filter}`
  );
  return data?.value ?? [];
}

export async function outlookInboxTotal(accessToken) {
  const folder = await graphRequest(
    accessToken,
    "/me/mailFolders/inbox?$select=totalItemCount"
  ).catch(() => null);
  return Number(folder?.totalItemCount || 0);
}

export async function fetchMailFolders(accessToken) {
  const data = await graphRequest(
    accessToken,
    "/me/mailFolders?$top=100&$select=id,displayName,parentFolderId,totalItemCount"
  );
  return data?.value ?? [];
}

export async function fetchAccount(accessToken) {
  const me = await graphRequest(accessToken, "/me?$select=displayName,mail,userPrincipalName");
  return { name: me?.displayName || "", email: me?.mail || me?.userPrincipalName || "" };
}

export async function ensureFolder(accessToken, name, knownFolders) {
  const existing = (knownFolders ?? []).find(
    (folder) => folder.displayName?.toLowerCase() === name.toLowerCase()
  );
  if (existing) return existing.id;
  const created = await graphRequest(accessToken, "/me/mailFolders", {
    method: "POST",
    body: JSON.stringify({ displayName: name }),
  });
  return created?.id ?? null;
}

export async function moveMessage(accessToken, messageId, folderId) {
  return graphRequest(accessToken, `/me/messages/${messageId}/move`, {
    method: "POST",
    body: JSON.stringify({ destinationId: folderId }),
  });
}

export async function renameOutlookFolder(accessToken, folderId, name) {
  return graphRequest(accessToken, `/me/mailFolders/${folderId}`, {
    method: "PATCH",
    body: JSON.stringify({ displayName: name }),
  });
}

export function toMessageRecord(message, folderNames, accountEmail) {
  const sender = message.from?.emailAddress ?? {};
  return {
    external_id: message.id,
    source: "outlook",
    account_email: accountEmail || "",
    subject: message.subject || "(no subject)",
    from_name: sender.name || sender.address || "Unknown sender",
    from_email: sender.address || "",
    preview: (message.bodyPreview || "").slice(0, 400),
    received_at: message.receivedDateTime || new Date().toISOString(),
    web_link: message.webLink || "",
    is_read: Boolean(message.isRead),
    importance: message.importance === "high" ? "high" : message.importance === "low" ? "low" : "normal",
    needs_reply: false,
    classified: false,
    folder: folderNames.get(message.parentFolderId) || "Inbox",
    suggested_folder: "",
    summary: "",
    reason: "",
  };
}