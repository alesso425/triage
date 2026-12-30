import { visitorAccessTokenSession } from "@/lib/oauth-tokens.server";
import { outlookRuleConditions } from "@/lib/mailbox-rules";
import { classifyOAuthProviderError, withOAuthApiRetry } from "@/lib/oauth-refresh";

const GRAPH = "https://graph.microsoft.com/v1.0";

export async function graphRequest(accessToken, path, options = {}) {
  return withOAuthApiRetry(accessToken, async (token) => {
    // A page marker from Graph is already a full URL; everything else is a path.
    const target = /^https:\/\//i.test(path) ? path : `${GRAPH}${path}`;
    let response;
    try {
      response = await fetch(target, {
        ...options,
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          ...(options.headers || {}),
        },
      });
    } catch (error) {
      throw classifyOAuthProviderError(error, "Outlook");
    }
    if (!response.ok) {
      throw classifyOAuthProviderError(
        Object.assign(new Error(`Outlook request failed (${response.status}).`), { status: response.status }),
        "Outlook"
      );
    }
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  });
}

// The visitor's own Outlook tokens, from their own Microsoft sign-in.
export async function getOutlookConnection(base44) {
  const accessToken = await visitorAccessTokenSession(base44, "outlook");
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

export async function searchInboxMessages(accessToken, query, top = 50) {
  const phrase = String(query || "").replace(/[\r\n]+/g, " ").trim();
  if (!phrase) return [];
  const search = `"${phrase.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  const data = await graphRequest(
    accessToken,
    `/me/mailFolders/inbox/messages?$top=${top}&$select=${MESSAGE_SELECT}&$search=${encodeURIComponent(search)}`,
    { headers: { ConsistencyLevel: "eventual" } }
  );
  return data?.value ?? [];
}

export async function fetchMailFolderMessages(accessToken, folderId, top = 30) {
  const data = await graphRequest(
    accessToken,
    `/me/mailFolders/${encodeURIComponent(folderId)}/messages?$top=${top}&$select=${MESSAGE_SELECT}&$orderby=receivedDateTime desc`
  );
  return data?.value ?? [];
}

// One page of mail older than `before` (ISO timestamp), newest first, so the
// backfill walks further back into the inbox on every pass.
// Graph's next link keeps the walk exact. It is only followed when it points at
// Graph itself, so a stored cursor can never carry the visitor's token elsewhere.
export async function fetchInboxOlderPage(accessToken, { top = 40, before = "", nextLink = "" } = {}) {
  if (nextLink && nextLink.startsWith(`${GRAPH}/`)) {
    const page = await graphRequest(accessToken, nextLink);
    return { messages: page?.value ?? [], nextLink: page?.["@odata.nextLink"] || "" };
  }
  const filter = before
    ? `&$filter=${encodeURIComponent(`receivedDateTime lt ${before}`)}`
    : "";
  const data = await graphRequest(
    accessToken,
    `/me/mailFolders/inbox/messages?$top=${top}&$select=${MESSAGE_SELECT}&$orderby=receivedDateTime desc${filter}`
  );
  return { messages: data?.value ?? [], nextLink: data?.["@odata.nextLink"] || "" };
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
  const me = await graphRequest(accessToken, "/me?$select=id,displayName,mail,userPrincipalName");
  return {
    name: me?.displayName || "",
    email: me?.mail || me?.userPrincipalName || "",
    subject: me?.id || "",
  };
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

export async function saveOutlookDraft(accessToken, draftId, replyToId, message) {
  let id = draftId || "";
  let created = false;
  if (!id) {
    const path = replyToId
      ? `/me/messages/${encodeURIComponent(replyToId)}/createReply`
      : "/me/messages";
    const draft = await graphRequest(accessToken, path, {
      method: "POST",
      body: JSON.stringify(replyToId ? {} : { subject: message.subject }),
    });
    id = draft?.id || "";
    if (!id) throw new Error("Outlook did not return a draft ID.");
    created = true;
  }

  const path = `/me/messages/${encodeURIComponent(id)}`;
  try {
    if (!created) {
      const current = await graphRequest(accessToken, `${path}/attachments?$select=id`);
      for (const attachment of current?.value || []) {
        await graphRequest(
          accessToken,
          `${path}/attachments/${encodeURIComponent(attachment.id)}`,
          { method: "DELETE" }
        );
      }
    }

    await graphRequest(accessToken, path, {
      method: "PATCH",
      body: JSON.stringify({
        subject: message.subject,
        body: { contentType: "HTML", content: message.html },
        toRecipients: message.toRecipients,
        ccRecipients: message.ccRecipients,
        bccRecipients: message.bccRecipients,
      }),
    });

    for (const file of message.attachments) {
      await graphRequest(accessToken, `${path}/attachments`, {
        method: "POST",
        body: JSON.stringify({
          "@odata.type": "#microsoft.graph.fileAttachment",
          name: file.name,
          contentType: file.contentType,
          contentBytes: file.contentBytes,
        }),
      });
    }
  } catch (error) {
    if (created) {
      try {
        await deleteOutlookDraft(accessToken, id);
      } catch (cleanupError) {
        throw new Error(
          `${error.message} Outlook also failed to remove the incomplete draft: ${cleanupError.message}`
        );
      }
    }
    throw error;
  }

  return id;
}

export async function deleteOutlookDraft(accessToken, draftId) {
  try {
    return await graphRequest(
      accessToken,
      `/me/messages/${encodeURIComponent(draftId)}`,
      { method: "DELETE" }
    );
  } catch (error) {
    if (/\b404\b/.test(error?.message || "")) return null;
    throw error;
  }
}

export async function setOutlookMessageReadState(accessToken, messageId, isRead) {
  return graphRequest(accessToken, `/me/messages/${encodeURIComponent(messageId)}`, {
    method: "PATCH",
    body: JSON.stringify({ isRead }),
  });
}

export async function renameOutlookFolder(accessToken, folderId, name) {
  return graphRequest(accessToken, `/me/mailFolders/${folderId}`, {
    method: "PATCH",
    body: JSON.stringify({ displayName: name }),
  });
}

async function setOutlookRuleEnabled(accessToken, ruleId, enabled) {
  return graphRequest(
    accessToken,
    `/me/mailFolders/inbox/messageRules/${encodeURIComponent(ruleId)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ isEnabled: enabled }),
    }
  );
}

export async function createOutlookRules(accessToken, matchValue, folderId, folderName) {
  const existing = await graphRequest(
    accessToken,
    "/me/mailFolders/inbox/messageRules?$top=100&$select=id,sequence"
  );
  let sequence = Math.max(
    0,
    ...(existing?.value || []).map((rule) => Number(rule.sequence)).filter(Number.isFinite)
  ) + 1;
  const conditions = outlookRuleConditions(matchValue);
  const ids = [];

  try {
    for (const condition of conditions) {
      const rule = await graphRequest(accessToken, "/me/mailFolders/inbox/messageRules", {
        method: "POST",
        body: JSON.stringify({
          displayName: `Triage: ${matchValue} -> ${folderName}`.slice(0, 255),
          sequence,
          isEnabled: true,
          conditions: condition,
          actions: { moveToFolder: folderId, stopProcessingRules: true },
        }),
      });
      if (!rule?.id) throw new Error("Outlook did not return a rule ID.");
      ids.push(rule.id);
      sequence += 1;
    }
    return ids;
  } catch (error) {
    const cleanupErrors = [];
    for (const id of ids) {
      try {
        await deleteOutlookRule(accessToken, id);
      } catch (cleanupError) {
        cleanupErrors.push(cleanupError);
      }
    }
    if (cleanupErrors.length) {
      throw new Error(
        `${error.message} Cleanup also failed for ${cleanupErrors.length} partially created Outlook rule(s).`
      );
    }
    throw error;
  }
}

export async function updateOutlookRulesEnabled(accessToken, ruleIds, enabled) {
  const changed = [];
  try {
    for (const id of ruleIds) {
      await setOutlookRuleEnabled(accessToken, id, enabled);
      changed.push(id);
    }
  } catch (error) {
    const rollbackErrors = [];
    for (const id of changed.reverse()) {
      try {
        await setOutlookRuleEnabled(accessToken, id, !enabled);
      } catch (rollbackError) {
        rollbackErrors.push(rollbackError);
      }
    }
    if (rollbackErrors.length) {
      throw new Error(
        `${error.message} Outlook could not roll back ${rollbackErrors.length} rule update(s).`
      );
    }
    throw error;
  }
}

export async function deleteOutlookRule(accessToken, ruleId) {
  try {
    return await graphRequest(
      accessToken,
      `/me/mailFolders/inbox/messageRules/${encodeURIComponent(ruleId)}`,
      { method: "DELETE" }
    );
  } catch (error) {
    if (!/\b404\b/.test(error?.message || "")) throw error;
    return null;
  }
}

export async function deleteOutlookRules(accessToken, ruleIds) {
  for (const id of ruleIds) await deleteOutlookRule(accessToken, id);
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