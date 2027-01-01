import { dispatchMailPushAlerts } from "@/lib/push-mail-alerts.server";
import { ensureOutlookSubscription } from "@/lib/outlook-subscriptions.server";
import {
  ensureFolder,
  fetchAccount,
  fetchInboxMessages,
  fetchInboxOlderPage,
  fetchMailFolders,
  fetchMailFolderMessages,
  searchInboxMessages,
  setOutlookMessageReadState,
  getOutlookConnection,
  moveMessage,
  outlookInboxTotal,
  toMessageRecord,
} from "@/lib/outlook.server";
import {
  ensureGmailLabel,
  archiveGmailMessage,
  fetchGmailAccount,
  fetchGmailInboxMessages,
  fetchGmailFolderMessages,
  fetchGmailLabels,
  fetchGmailOlderPage,
  fileGmailMessage,
  getGmailConnection,
  gmailInboxTotal,
  searchGmailInboxMessages,
  setGmailMessageReadState,
  threadHasSentReply,
  toGmailMessageRecord,
  trashGmailMessage,
  unfileGmailMessage,
  untrashGmailMessage,
} from "@/lib/gmail.server";
import {
  ensureImapFolder,
  ensureImapFolderOn,
  imapAnsweredIds,
  imapFoldersOn,
  imapInboxOn,
  imapInboxPageOn,
  imapInboxTotalOn,
  imapInboxSearchOn,
  setImapMessageReadStateOn,
  listImapFolders,
  moveImapMessage,
  moveImapMessageOn,
  renameImapFolder,
  restoreImapMessage,
  toImapMessageRecord,
  trashImapMessage,
  trashImapMessageOn,
  withImap,
} from "@/lib/imap.server";
import { clearConnection } from "@/lib/oauth-tokens.server";
import { assertPublicImapHost, normalizeImapConnectionTarget } from "@/lib/imap-target";
import { orderRulesForPrecedence, rulesForSource } from "@/lib/mailbox-rules";
import {
  failedMoveBacklogQuery,
  recordsWithFailedMoves,
  unclassifiedBacklogQuery,
} from "@/lib/automation-backlog";
import { classifyMessages } from "@/lib/triage.server";
import { executeMailboxActions } from "@/lib/automation-actions";
import { deleteImapMailbox, deleteMailboxRecords } from "@/lib/mailbox-lifecycle";
import { withSyncLease } from "@/lib/sync-lease";

export const SOURCE_LABELS = { outlook: "Outlook", gmail: "Gmail" };

export const SUGGESTED_FOLDERS = [
  "Clients",
  "Contracts",
  "Finance",
  "Team",
  "Recruiting",
  "Newsletters",
];

const TINTS = ["#B4512F", "#8A6A2F", "#3F5B4A", "#5B6B8A", "#7A5B7A", "#4F6B63", "#8A8A85"];

export function tintFor(name) {
  let hash = 0;
  for (let index = 0; index < name.length; index += 1) {
    hash = (hash * 31 + name.charCodeAt(index)) % 9973;
  }
  return TINTS[hash % TINTS.length];
}

export async function setMessageReadState(base44, id, isRead) {
  const record = await base44.asServiceRole.entities.MailMessage.get(id);
  const entry = await getSourceEntry(base44, record.source || "outlook");
  if (!entry) throw new Error("That mailbox isn’t connected any more.");

  if (entry.provider === "gmail") {
    await setGmailMessageReadState(
      entry.connection.accessToken,
      gmailId(record),
      isRead
    );
  } else if (entry.provider === "outlook") {
    await setOutlookMessageReadState(
      entry.connection.accessToken,
      record.external_id,
      isRead
    );
  } else {
    const folders = await loadFolders(base44);
    const folder = folders.find(
      (item) =>
        (item.source || "outlook") === entry.source &&
        item.name === (record.folder || "Inbox")
    );
    const path =
      record.folder === "Inbox" ? "INBOX" : folder?.external_id || record.folder || "INBOX";
    const uid = String(record.external_id || "").split(":").pop();
    await withImapEntry(entry, (session) =>
      setImapMessageReadStateOn(session.client, path, uid, record.message_id, isRead)
    );
  }

  await base44.asServiceRole.entities.MailMessage.update(id, { is_read: isRead });
  return { id, is_read: isRead };
}

export function sortGmailFirst(sources) {
  return sources
    .slice()
    .sort((a, b) => (a.source === "gmail" ? -1 : b.source === "gmail" ? 1 : 0));
}

async function oauthSource(base44, provider, connectionFor, accountFor) {
  const label = SOURCE_LABELS[provider];
  try {
    const connection = await connectionFor(base44);
    if (!connection) return null;
    return {
      source: provider,
      provider,
      label,
      connection,
      account: await accountFor(connection.accessToken),
    };
  } catch (error) {
    return {
      source: provider,
      provider,
      label,
      connection: null,
      account: null,
      error: error?.message || `${label} connection failed.`,
      connectionStatus: error?.connectionStatus || "temporarily_unavailable",
    };
  }
}

// Gmail and Outlook count as connected only once this visitor has signed in to
// their own account, so a new visitor starts with nothing.
export async function getSources(base44) {
  const [outlook, gmail, imap] = await Promise.all([
    oauthSource(base44, "outlook", getOutlookConnection, fetchAccount),
    oauthSource(base44, "gmail", getGmailConnection, fetchGmailAccount),
    loadImapSources(base44),
  ]);
  return [outlook, gmail, ...imap].filter(Boolean);
}

// IMAP mailboxes belong to one app user. Passwords live in a record only the
// server can read, so a config built here never travels back to the browser.
async function loadImapSources(base44) {
  const accounts = pageItems(await base44.asServiceRole.entities.MailAccount.filter({}, { limit: 50 }));
  if (!accounts.length) return [];

  const ids = accounts.map((account) => account.id);
  const credentials = pageItems(
    await base44.asServiceRole.entities.MailCredential.filter(
      { account_id: { $in: ids } },
      { limit: 50 }
    )
  );
  const passwordById = new Map(credentials.map((item) => [item.account_id, item.password]));

  return accounts.map((account) => ({
      source: `imap:${account.id}`,
      provider: "imap",
      label: account.label || "IMAP",
      account: { name: account.label || "", email: account.email || "" },
      host: account.host || "",
      username: account.username || account.email || "",
      config: passwordById.has(account.id)
        ? {
            host: account.host,
            port: account.port || 993,
            username: account.username || account.email,
            password: passwordById.get(account.id),
          }
        : null,
      error: passwordById.has(account.id) ? "" : "The saved IMAP credential is missing.",
      connectionStatus: passwordById.has(account.id) ? "connected" : "reconnect_required",
    }));
}

// Whether a mailbox is still connected, without asking the provider for its
// account details — cheap enough to run before a page opens.
export async function hasConnectedMailbox(base44) {
  const [tokens, imapCount] = await Promise.all([
    base44.asServiceRole.entities.MailOAuthToken.filter({}, { limit: 1 }),
    base44.asServiceRole.entities.MailAccount.count({}),
  ]);
  return (tokens?.items?.length || 0) > 0 || imapCount > 0;
}

export async function getSourceEntry(base44, source) {
  const sources = await getSources(base44);
  const entry = sources.find((item) => item.source === source) || null;
  if (entry?.error) throw new Error(entry.error);
  return entry;
}

function gmailId(record) {
  return String(record.external_id || "").replace(/^gmail:/, "");
}

function pageItems(page) {
  return page?.items ?? (Array.isArray(page) ? page : []);
}

export async function loadFolders(base44) {
  return pageItems(await base44.asServiceRole.entities.MailFolder.filter({}, { limit: 200 }));
}

// Every folder's total in one grouped read. Counting folder by folder is what
// pushes a caller past the entity rate limit on a mailbox with many folders.
export async function folderCounts(base44, source) {
  const result = await base44.asServiceRole.entities.MailMessage.aggregate({
    query: { source },
    groupBy: "folder",
  });
  const counts = new Map();
  for (const row of result?.rows ?? []) {
    counts.set(row.folder || "Inbox", row.count || 0);
  }
  return counts;
}

export async function loadSetup(base44) {
  const list = pageItems(await base44.asServiceRole.entities.TriageSetup.filter({}, { limit: 1 }));
  return list[0] || null;
}

export async function isSetupComplete(base44) {
  const setup = await loadSetup(base44);
  return Boolean(setup?.setup_complete);
}

// Which mailbox the app is showing. One mailbox at a time: Today, Inbox,
// Folders and Rules all read from the source returned here.
export async function getFocus(base44) {
  const [sources, setup] = await Promise.all([getSources(base44), loadSetup(base44)]);
  const ordered = sortGmailFirst(sources);
  const available = ordered.map((entry) => entry.source);
  const focused = available.includes(setup?.focused_source)
    ? setup.focused_source
    : available[0] || "gmail";
  return { focused, sources: ordered, setup };
}

export async function saveFocus(base44, source) {
  const setup = await loadSetup(base44);
  if (setup) {
    return base44.asServiceRole.entities.TriageSetup.update(setup.id, { focused_source: source });
  }
  return base44.asServiceRole.entities.TriageSetup.create({
    setup_complete: false,
    folder_count: 0,
    focused_source: source,
  });
}

export function matchesRule(record, rule) {
  const needle = String(rule.match_value || "").toLowerCase().trim();
  if (!needle) return false;
  const haystack = [record.from_email, record.from_name, record.subject, record.preview]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return haystack.includes(needle);
}

// The provider-native folder/label list, used as the cache automation moves mail against.
export async function providerCache(entry) {
  if (entry.provider === "imap") {
    const folders = entry.client
      ? await imapFoldersOn(entry.client)
      : await listImapFolders(entry.config);
    return folders.map((folder) => ({ id: folder.path, displayName: folder.name }));
  }
  const token = entry.connection.accessToken;
  return entry.provider === "gmail"
    ? fetchGmailLabels(token)
    : fetchMailFolders(token);
}

export async function providerFolders(entry) {
  if (entry.provider === "imap") {
    const folders = await listImapFolders(entry.config);
    return folders.map((folder) => ({ id: folder.path, name: folder.name, count: 0 }));
  }
  const token = entry.connection.accessToken;
  if (entry.provider === "gmail") {
    const labels = await fetchGmailLabels(token);
    return labels.map((label) => ({
      id: label.id,
      name: label.name,
      count: Number(label.messagesTotal || 0),
    }));
  }
  const folders = await fetchMailFolders(token);
  return folders.map((folder) => ({
    id: folder.id,
    name: folder.displayName || "",
    count: folder.totalItemCount || 0,
  }));
}

export async function ensureProviderFolder(entry, name, cache) {
  if (entry.provider === "imap") {
    const path = entry.client
      ? await ensureImapFolderOn(entry.client, name, cache)
      : await ensureImapFolder(entry.config, name, cache);
    if (path && !cache.some((item) => item.id === path)) {
      cache.push({ id: path, displayName: name });
    }
    return path;
  }
  const token = entry.connection.accessToken;
  if (entry.provider === "gmail") {
    const id = await ensureGmailLabel(token, name, cache);
    if (id && !cache.some((label) => label.id === id)) cache.push({ id, name });
    return id;
  }
  const id = await ensureFolder(token, name, cache);
  if (id && !cache.some((folder) => folder.id === id)) cache.push({ id, displayName: name });
  return id;
}

// Re-reads the folders the account itself has, so a folder renamed, deleted or
// created on the server is picked up before automation runs against the mapping.
export async function refreshSourceFolders(base44, entry) {
  const folders = (await loadFolders(base44)).filter(
    (folder) => (folder.source || "outlook") === entry.source
  );
  if (!folders.length) return { repaired: 0, created: 0 };

  return withImapEntry(entry, async (session) => {
    const cache = await providerCache(session);
    if (!cache.length) throw new Error("The mailbox returned no readable folders.");
    const idByName = new Map(
      cache.map((item) => [
        String(item.displayName || item.name || "").toLowerCase(),
        item.id,
      ])
    );
    const updates = [];
    let repaired = 0;
    let created = 0;

    for (const folder of folders) {
      const id = idByName.get(folder.name.toLowerCase());
      if (id) {
        if (id !== folder.external_id) {
          updates.push({ id: folder.id, external_id: id });
          repaired += 1;
        }
        continue;
      }
      const path = await ensureProviderFolder(session, folder.name, cache);
      if (path) {
        updates.push({ id: folder.id, external_id: path });
        created += 1;
      }
    }

    if (updates.length) await base44.asServiceRole.entities.MailFolder.bulkUpdate(updates);
    return { repaired, created };
  });
}

export async function fileInProvider(entry, record, target, cache) {
  if (entry.provider === "imap") {
    const path = await ensureProviderFolder(entry, target, cache);
    if (!path) throw new Error(`Couldn’t find the destination folder “${target}”.`);
    const uid = String(record.external_id || "").split(":").pop();
    const movedUid = entry.client
      ? await moveImapMessageOn(entry.client, uid, path, record.message_id)
      : await moveImapMessage(entry.config, uid, path, record.message_id);
    return movedUid ? { external_id: `${entry.source}:${movedUid}` } : null;
  }
  const token = entry.connection.accessToken;
  if (entry.provider === "gmail") {
    const labelId = await ensureProviderFolder(entry, target, cache);
    if (!labelId) throw new Error(`Couldn’t find the destination folder “${target}”.`);
    await fileGmailMessage(token, gmailId(record), labelId);
    return null;
  }
  const folderId = await ensureProviderFolder(entry, target, cache);
  if (!folderId) throw new Error(`Couldn’t find the destination folder “${target}”.`);
  const moved = await moveMessage(token, record.external_id, folderId);
  return moved?.id ? { external_id: moved.id } : null;
}

export async function archiveInProvider(base44, record) {
  const entry = await getSourceEntry(base44, record.source || "outlook");
  if (!entry) throw new Error("That mailbox isn’t connected any more.");
  const cache = await providerCache(entry);
  const folderId = await ensureProviderFolder(entry, "Archive", cache);
  if (!folderId) throw new Error("Couldn’t create or find the Archive folder.");

  if (entry.provider === "gmail") {
    await archiveGmailMessage(
      entry.connection.accessToken,
      gmailId(record),
      folderId
    );
    return { archive_folder_id: folderId };
  }
  if (entry.provider === "outlook") {
    const moved = await moveMessage(
      entry.connection.accessToken,
      record.external_id,
      folderId
    );
    return {
      archive_folder_id: folderId,
      ...(moved?.id ? { external_id: moved.id } : {}),
    };
  }

  return withImapEntry(entry, async (session) => {
    const path = folderId;
    const uid = String(record.external_id || "").split(":").pop();
    const movedUid = await moveImapMessageOn(
      session.client,
      uid,
      path,
      record.message_id
    );
    return {
      archive_folder_id: path,
      ...(movedUid ? { external_id: `${entry.source}:${movedUid}` } : {}),
    };
  });
}

// Sends the message to the mailbox's own Trash, so the provider keeps the copy
// and the app can drop its record.
export async function trashInProvider(entry, record) {
  if (entry.provider === "imap") {
    const uid = String(record.external_id || "").split(":").pop();
    if (entry.client) await trashImapMessageOn(entry.client, uid);
    else await trashImapMessage(entry.config, uid);
    return;
  }
  const token = entry.connection.accessToken;
  if (entry.provider === "gmail") {
    await trashGmailMessage(token, gmailId(record));
    return;
  }
  await moveMessage(token, record.external_id, "deleteditems");
}

// What Trash keeps so a deleted message can be put back: the record the app
// dropped, plus where to find it in the mailbox's own Trash.
export function trashSnapshot(record) {
  return {
    source: record.source || "outlook",
    account_email: record.account_email || "",
    external_id: record.external_id || "",
    message_id: record.message_id || "",
    subject: record.subject || "(no subject)",
    from_name: record.from_name || "",
    from_email: record.from_email || "",
    preview: record.preview || "",
    summary: record.summary || "",
    reason: record.reason || "",
    received_at: record.received_at || "",
    web_link: record.web_link || "",
    importance: record.importance || "normal",
    needs_reply: Boolean(record.needs_reply),
    folder: record.folder || "Inbox",
    trashed_at: new Date().toISOString(),
  };
}

// Pulls a message back out of the mailbox's own Trash and into its inbox.
// A move can hand back a new id, which the caller stores on the record.
export async function restoreFromProvider(entry, record) {
  if (entry.provider === "imap") {
    const uid = await restoreImapMessage(entry.config, "Trash", record.message_id);
    return uid ? `${entry.source}:${uid}` : null;
  }

  const token = entry.connection.accessToken;
  if (entry.provider === "gmail") {
    await untrashGmailMessage(token, gmailId(record));
    return null;
  }

  const moved = await moveMessage(token, record.external_id, "inbox");
  return moved?.id || null;
}

async function syncSource(base44, entry, sourceFolders) {
  if (entry.provider === "imap") {
    // One connection carries the whole sync: the folder check, the inbox read and
    // every move the automation makes.
    return withImapEntry(entry, async (session) => {
      const cache = await providerCache(session);
      for (const folder of sourceFolders) {
        const exists = cache.some(
          (item) => String(item.displayName || "").toLowerCase() === folder.name.toLowerCase()
        );
        if (!exists) await ensureProviderFolder(session, folder.name, cache);
      }
      const messages = await imapInboxOn(session.client, 50);
      const raw = messages.map((message) => toImapMessageRecord(message, session));
      return finishSync(base44, session, sourceFolders, raw, cache);
    });
  }

  const accountEmail = entry.account?.email || "";
  const rulesPage = await base44.asServiceRole.entities.FolderRule.filter({}, { limit: 200 });
  const nativeTargets = new Set(
    rulesForSource(pageItems(rulesPage), entry.source)
      .filter((rule) => rule.enabled && rule.native_managed)
      .map((rule) => rule.target_folder)
  );
  const nativeFolders = sourceFolders.filter(
    (folder) => nativeTargets.has(folder.name) && folder.external_id
  );

  let cache = [];
  let raw = [];

  if (entry.provider === "gmail") {
    const token = entry.connection.accessToken;
    cache = await fetchGmailLabels(token);
    for (const folder of sourceFolders) {
      const exists = cache.some(
        (label) => label.name?.toLowerCase() === folder.name.toLowerCase()
      );
      if (!exists) await ensureProviderFolder(entry, folder.name, cache);
    }
    const labelNames = new Map(cache.map((label) => [label.id, label.name]));
    const messages = await fetchGmailInboxMessages(token, 50);
    raw = messages.map((message) => toGmailMessageRecord(message, accountEmail, labelNames));
    for (const folder of nativeFolders) {
      const filed = await fetchGmailFolderMessages(token, folder.external_id, 30);
      raw.push(
        ...filed.map((message) => ({
          ...toGmailMessageRecord(message, accountEmail, labelNames),
          folder: folder.name,
          classified: true,
        }))
      );
    }
  } else {
    const token = entry.connection.accessToken;
    cache = await fetchMailFolders(token);
    for (const folder of sourceFolders) {
      const exists = cache.some(
        (item) => item.displayName?.toLowerCase() === folder.name.toLowerCase()
      );
      if (!exists) await ensureProviderFolder(entry, folder.name, cache);
    }
    const folderNamesById = new Map(cache.map((folder) => [folder.id, folder.displayName]));
    const messages = await fetchInboxMessages(token, 50);
    raw = messages.map((message) => toMessageRecord(message, folderNamesById, accountEmail));
    for (const folder of nativeFolders) {
      const filed = await fetchMailFolderMessages(token, folder.external_id, 30);
      raw.push(
        ...filed.map((message) => ({
          ...toMessageRecord(message, folderNamesById, accountEmail),
          folder: folder.name,
          classified: true,
        }))
      );
    }
  }

  return finishSync(base44, entry, sourceFolders, raw, cache);
}

// One mailbox's whole read: new inbox mail in, current rules applied.
export async function syncMailbox(base44, source) {
  const entry = await getSourceEntry(base44, source);
  if (!entry) return { connected: false, imported: 0, classified: 0, filed: 0 };

  const folders = (await loadFolders(base44)).filter(
    (folder) => (folder.source || "outlook") === source
  );
  if (!folders.length) {
    return { connected: true, needsSetup: true, imported: 0, classified: 0, filed: 0 };
  }

  const result = await syncSource(base44, entry, folders);
  const backlog = await applyUnclassifiedBacklog(base44, entry, folders);
  const answered = await clearAnsweredReplies(base44, source);
  return {
    connected: true,
    answered,
    ...result,
    classified: (result.classified || 0) + backlog.classified,
    filed: (result.filed || 0) + backlog.filed,
    failedMoves: [...(result.failedMoves || []), ...backlog.failedMoves],
  };
}

export async function searchInboxContent(base44, entry, query) {
  const sourceFolders = (await loadFolders(base44)).filter(
    (folder) => (folder.source || "outlook") === entry.source
  );
  if (!sourceFolders.length) return [];

  return withImapEntry(entry, async (session) => {
    let cache;
    let raw;
    if (session.provider === "imap") {
      cache = await providerCache(session);
      const messages = await imapInboxSearchOn(session.client, query, 50);
      raw = messages.map((message) => toImapMessageRecord(message, session));
    } else if (session.provider === "gmail") {
      cache = await fetchGmailLabels(session.connection.accessToken);
      const labelNames = new Map(cache.map((label) => [label.id, label.name]));
      const messages = await searchGmailInboxMessages(
        session.connection.accessToken,
        query,
        50
      );
      raw = messages.map((message) =>
        toGmailMessageRecord(message, session.account?.email || "", labelNames)
      );
    } else {
      cache = await fetchMailFolders(session.connection.accessToken);
      const folderNames = new Map(cache.map((folder) => [folder.id, folder.displayName]));
      const messages = await searchInboxMessages(
        session.connection.accessToken,
        query,
        50
      );
      raw = messages.map((message) =>
        toMessageRecord(message, folderNames, session.account?.email || "")
      );
    }

    if (!raw.length) return [];
    await finishSync(base44, session, sourceFolders, raw, cache, false);
    return raw.map((record) => record.external_id);
  });
}

export async function finishSync(
  base44,
  entry,
  sourceFolders,
  raw,
  cache,
  applyRules = true
) {
  const uniqueRaw = [...new Map(raw.map((record) => [record.external_id, record])).values()];
  const existing = [];
  const externalIds = uniqueRaw.map((record) => record.external_id);
  for (let index = 0; index < externalIds.length; index += 200) {
    const existingPage = await base44.asServiceRole.entities.MailMessage.filter(
      { source: entry.source, external_id: { $in: externalIds.slice(index, index + 200) } },
      { limit: 200 }
    );
    existing.push(...pageItems(existingPage));
  }
  const known = new Set(existing.map((record) => record.external_id));
  const fresh = uniqueRaw.filter((record) => !known.has(record.external_id));
  const created = [];
  for (let index = 0; index < fresh.length; index += 100) {
    const result = await base44.asServiceRole.entities.MailMessage.bulkCreate(
      fresh.slice(index, index + 100)
    );
    created.push(...pageItems(result));
  }

  const rawById = new Map(uniqueRaw.map((record) => [record.external_id, record]));
  const updates = [];
  const refreshedExisting = existing.map((record) => {
    const current = rawById.get(record.external_id);
    if (!current) return record;
    const folder = current.folder || record.folder;
    const classified = Boolean(record.classified || current.classified);
    const isRead = Boolean(current.is_read);
    if (
      folder !== record.folder ||
      classified !== Boolean(record.classified) ||
      isRead !== Boolean(record.is_read)
    ) {
      updates.push({ id: record.id, folder, classified, is_read: isRead });
    }
    return { ...record, folder, classified, is_read: isRead };
  });
  for (let index = 0; index < updates.length; index += 100) {
    await base44.asServiceRole.entities.MailMessage.bulkUpdate(updates.slice(index, index + 100));
  }

  const all = [...created, ...refreshedExisting];
  const result = applyRules
    ? await applyAutomation(base44, entry, sourceFolders, all, cache, false)
    : { classified: 0, filed: 0, failedMoves: [] };

  return { source: entry.source, imported: created.length, ...result };
}

// Runs work against an IMAP mailbox on a single connection, so a sync doesn't
// pay a TLS handshake for every folder or message it touches.
export async function withImapEntry(entry, run) {
  if (entry.provider !== "imap") return run(entry);
  return withImap(entry.config, (client) => run({ ...entry, client }));
}

async function unfileInProvider(entry, record, cache) {
  if (entry.provider === "imap") {
    const folder = cache.find(
      (item) => String(item.displayName || "").toLowerCase() === String(record.folder).toLowerCase()
    );
    const uid = await restoreImapMessage(entry.config, folder?.id || record.folder, record.message_id);
    return uid ? { external_id: `${entry.source}:${uid}` } : null;
  }
  const token = entry.connection.accessToken;
  if (entry.provider === "gmail") {
    const label = cache.find(
      (item) => item.name?.toLowerCase() === String(record.folder).toLowerCase()
    );
    if (!label) throw new Error(`Couldn’t find the folder “${record.folder}” to restore this email.`);
    await unfileGmailMessage(token, gmailId(record), label.id);
    return null;
  }
  const inbox = cache.find((item) => item.displayName?.toLowerCase() === "inbox");
  if (!inbox) throw new Error("Couldn’t find the Inbox folder to restore this email.");
  const moved = await moveMessage(token, record.external_id, inbox.id);
  return moved?.id ? { external_id: moved.id } : null;
}

export async function applyAutomation(base44, entry, sourceFolders, messages, cache, reclassify) {
  const folderNames = new Set(sourceFolders.map((folder) => folder.name));
  const candidates = reclassify
    ? messages
    : messages.filter((record) => !record.classified);
  const pending = candidates.slice(0, 40);

  const verdicts = pending.length
    ? await classifyMessages(base44, pending, [...folderNames])
    : [];
  if (verdicts.length) await base44.asServiceRole.entities.MailMessage.bulkUpdate(verdicts);

  const verdictById = new Map(verdicts.map((verdict) => [verdict.id, verdict]));
  const rules = orderRulesForPrecedence(
    rulesForSource(
      pageItems(await base44.asServiceRole.entities.FolderRule.filter({}, { limit: 200 })),
      entry.source
    ).filter((rule) => rule.enabled)
  );

  const actions = [];
  const clearErrorIds = [];
  const notificationUpdates = [];
  for (const record of messages) {
    const merged = { ...record, ...(verdictById.get(record.id) || {}) };
    const rule = rules.find((candidate) => matchesRule(merged, candidate));
    const target = rule ? rule.target_folder : merged.suggested_folder;

    if (!target) {
      if (reclassify && merged.folder && merged.folder !== "Inbox") {
        actions.push({ type: "restore", record, merged });
      } else if (record.automation_error) {
        clearErrorIds.push(record.id);
      }
      continue;
    }

    if (merged.folder === target) {
      const ruleId = rule?.id || "";
      if (record.notification_rule_id !== ruleId) {
        notificationUpdates.push({ id: record.id, notification_rule_id: ruleId });
      }
      if (record.automation_error) clearErrorIds.push(record.id);
      continue;
    }
    actions.push({
      type: "file",
      record,
      merged,
      rule,
      target_folder: target,
      invalidTarget: !folderNames.has(target),
    });
  }

  const outcomes = await executeMailboxActions(actions, (action) => {
    if (action.invalidTarget) {
      throw new Error(`The destination folder “${action.target_folder}” no longer exists.`);
    }
    return action.type === "restore"
      ? unfileInProvider(entry, action.merged, cache)
      : fileInProvider(entry, action.record, action.target_folder, cache);
  });
  const folderUpdates = [];
  const idUpdates = [];
  const tally = new Map();
  for (const { action, result } of outcomes.completed) {
    if (action.type === "restore") {
      if (result?.external_id) idUpdates.push({ id: action.record.id, external_id: result.external_id });
      folderUpdates.push({
        id: action.record.id,
        folder: "Inbox",
        automation_error: "",
        notification_rule_id: "",
      });
      continue;
    }
    if (result?.external_id) idUpdates.push({ id: action.record.id, external_id: result.external_id });
    folderUpdates.push({
      id: action.record.id,
      folder: action.target_folder,
      needs_reply: false,
      automation_error: "",
      notification_rule_id: action.rule?.id || "",
    });
    if (action.rule) tally.set(action.rule.id, (tally.get(action.rule.id) || 0) + 1);
  }

  const failedMoves = outcomes.failed;
  const messageUpdates = [
    ...folderUpdates,
    ...notificationUpdates,
    ...failedMoves.map((failure) => ({ id: failure.id, automation_error: failure.error })),
    ...clearErrorIds.map((id) => ({ id, automation_error: "" })),
  ];
  // One write per automation pass: a record's new provider id rides along with
  // its folder change instead of a second batch. Several separate writes per
  // pass is what a visitor's request allowance ran out on during a sync.
  const externalIdById = new Map(idUpdates.map((update) => [update.id, update.external_id]));
  const updatedIds = new Set(messageUpdates.map((update) => update.id));
  const mergedUpdates = messageUpdates.map((update) =>
    externalIdById.has(update.id)
      ? { ...update, external_id: externalIdById.get(update.id) }
      : update
  );
  for (const update of idUpdates) {
    if (!updatedIds.has(update.id)) mergedUpdates.push(update);
  }
  if (mergedUpdates.length) {
    await base44.asServiceRole.entities.MailMessage.bulkUpdate(mergedUpdates);
  }

  const ruleUpdates = [...tally].map(([id, increment]) => {
    const rule = rules.find((candidate) => candidate.id === id);
    return { id, matched_count: (rule?.matched_count || 0) + increment };
  });
  if (ruleUpdates.length) await base44.asServiceRole.entities.FolderRule.bulkUpdate(ruleUpdates);

  return {
    classified: verdicts.length,
    filed: folderUpdates.length,
    failedMoves,
  };
}

async function applyUnclassifiedBacklog(base44, entry, sourceFolders) {
  let page = await base44.asServiceRole.entities.MailMessage.filter(
    unclassifiedBacklogQuery(entry.source),
    { sort: "received_at", limit: 40 }
  );
  let messages = pageItems(page);
  if (!messages.length) {
    page = await base44.asServiceRole.entities.MailMessage.filter(
      failedMoveBacklogQuery(entry.source),
      { sort: "-received_at", limit: 40 }
    );
    messages = recordsWithFailedMoves(pageItems(page)).slice(0, 40);
  }
  if (!messages.length) return { classified: 0, filed: 0, failedMoves: [] };

  return withImapEntry(entry, async (session) => {
    const cache = await providerCache(session);
    return applyAutomation(base44, session, sourceFolders, messages, cache, false);
  });
}

async function markAnswered(base44, ids) {
  if (!ids.length) return 0;
  await base44.asServiceRole.entities.MailMessage.updateMany(
    { id: { $in: ids } },
    { $set: { needs_reply: false } }
  );
  return ids.length;
}

// Looks in each mailbox's Sent folder for an answer the app hasn't recorded yet.
export async function clearAnsweredReplies(base44, source, known) {
  const sources = known || (await getSources(base44));
  const targets = source ? sources.filter((entry) => entry.source === source) : sources;
  let total = 0;

  for (const entry of targets) {
    if (entry.error) continue;
    if (entry.provider === "gmail") total += await clearGmailReplies(base44, entry);
    if (entry.provider === "imap") total += await clearImapReplies(base44, entry);
  }
  return total;
}

async function clearGmailReplies(base44, entry, limit = 25) {
  const page = await base44.asServiceRole.entities.MailMessage.filter(
    { source: entry.source, needs_reply: true },
    { sort: "-received_at", limit }
  );
  const candidates = page.items ?? [];

  const checks = await Promise.all(
    candidates.map(async (mail) => {
      const id = String(mail.external_id || "").replace(/^gmail:/, "");
      const after = new Date(mail.received_at || 0).getTime();
      if (!id || !after) return null;
      const answered = await threadHasSentReply(
        entry.connection.accessToken,
        id,
        after
      );
      return answered ? mail.id : null;
    })
  );

  return markAnswered(base44, checks.filter(Boolean));
}

async function clearImapReplies(base44, entry, limit = 25) {
  const page = await base44.asServiceRole.entities.MailMessage.filter(
    { source: entry.source, needs_reply: true },
    { sort: "-received_at", limit }
  );
  const candidates = page.items ?? [];
  if (!candidates.length) return 0;
  const answered = await imapAnsweredIds(entry.config, candidates);
  return markAnswered(base44, answered);
}

async function runSyncUnlocked(base44, pushSubject, sourceFilter, appOrigin) {
  const syncStartedAt = new Date().toISOString();
  const allSources = await getSources(base44);
  if (!allSources.length) {
    return { connected: false, imported: 0, classified: 0, filed: 0, sources: [] };
  }
  const sources = sourceFilter
    ? allSources.filter((entry) => entry.source === sourceFilter)
    : allSources;
  if (!sources.length) {
    return {
      connected: false,
      imported: 0,
      classified: 0,
      filed: 0,
      sources: [],
      errors: [{ source: sourceFilter, error: "That mailbox is no longer connected." }],
    };
  }

  const folders = await loadFolders(base44);
  if (!folders.length) {
    return {
      connected: true,
      needsSetup: true,
      imported: 0,
      classified: 0,
      filed: 0,
      sources: [],
    };
  }

  let imported = 0;
  let classified = 0;
  let filed = 0;
  const results = [];
  const errors = [];

  for (const entry of sources) {
    if (entry.error) {
      errors.push({ source: entry.source, error: entry.error });
      continue;
    }
    const sourceFolders = folders.filter(
      (folder) => (folder.source || "outlook") === entry.source
    );
    if (!sourceFolders.length) continue;
    try {
      await refreshSourceFolders(base44, entry);
      const result = await syncSource(base44, entry, sourceFolders);
      const backlog = await applyUnclassifiedBacklog(base44, entry, sourceFolders);
      const combined = {
        ...result,
        classified: (result.classified || 0) + backlog.classified,
        filed: (result.filed || 0) + backlog.filed,
        failedMoves: [...(result.failedMoves || []), ...backlog.failedMoves],
      };
      await base44.asServiceRole.entities.MailWebhookSubscription.updateMany(
        {
          source: entry.source,
          pending_event_at: { $lte: syncStartedAt },
        },
        {
          $unset: { pending_event_at: "" },
          $set: { last_error: "" },
        }
      );
      try {
        combined.emailAlerts = await dispatchMailPushAlerts(base44, entry.source, pushSubject);
      } catch (error) {
        errors.push({
          source: entry.source,
          error: `Email alert delivery failed: ${error?.message || "Push delivery failed."}`,
        });
      }
      if (entry.provider === "outlook" && appOrigin) {
        try {
          combined.changeNotifications = await ensureOutlookSubscription(
            base44,
            entry,
            appOrigin
          );
        } catch (error) {
          errors.push({
            source: entry.source,
            error: `Change notification setup failed: ${error?.message || "Subscription unavailable."}`,
          });
        }
      }
      imported += combined.imported || 0;
      classified += combined.classified || 0;
      filed += combined.filed || 0;
      results.push(combined);
      if (combined.failedMoves.length) {
        errors.push({
          source: entry.source,
          failedMoves: combined.failedMoves,
        });
      }
    } catch (error) {
      errors.push({ source: entry.source, error: error?.message || "Mailbox sync failed." });
    }
  }

  let answered = 0;
  try {
    answered = await clearAnsweredReplies(base44, sourceFilter, allSources);
  } catch (error) {
    errors.push({ source: "sent-folder-check", error: error?.message || "Couldn’t check replies." });
  }

  return { connected: true, imported, classified, filed, answered, sources: results, errors };
}

export async function runSync(base44, pushSubject, sourceFilter, appOrigin) {
  const setup = await loadSetup(base44);
  const runAndRecord = async () => {
    try {
      const result = await runSyncUnlocked(base44, pushSubject, sourceFilter, appOrigin);
      const completedAt = new Date().toISOString();
      const failures = (result.errors || []).flatMap((failure) =>
        failure.failedMoves?.length
          ? failure.failedMoves.map((move) => move.error)
          : [failure.error || `${failure.source || "Mailbox"} sync failed.`]
      );
      const lastSyncError = failures.join("; ").slice(0, 1000);
      if (setup?.id) {
        await base44.asServiceRole.entities.TriageSetup.update(setup.id, {
          last_sync_at: completedAt,
          last_sync_error: lastSyncError,
        });
      }
      return {
        ...result,
        last_sync_at: completedAt,
        last_sync_error: lastSyncError,
      };
    } catch (error) {
      if (setup?.id) {
        await base44.asServiceRole.entities.TriageSetup.update(setup.id, {
          last_sync_at: new Date().toISOString(),
          last_sync_error: error?.message || "Mailbox sync failed.",
        });
      }
      throw error;
    }
  };
  return withSyncLease(
    base44.asServiceRole.entities.TriageSetup,
    setup?.id,
    runAndRecord
  );
}

// Signs in, confirms the server answers, then stores the mailbox. The password
// goes to a record only the server reads; the browser never gets it back.
export async function connectImapAccount(base44, input) {
  const repairSource = input.source || "";
  let account = null;
  let accountId = "";
  let config;

  if (repairSource) {
    const entry = (await getSources(base44)).find((candidate) => candidate.source === repairSource);
    if (!entry || entry.provider !== "imap") throw new Error("That mailbox is not available to this visitor.");
    accountId = repairSource.slice("imap:".length);
    account = await base44.asServiceRole.entities.MailAccount.get(accountId);
    config = {
      ...normalizeImapConnectionTarget(account.host, account.port || 993),
      username: (account.username || account.email).trim(),
      password: input.password,
    };
  } else {
    config = {
      ...normalizeImapConnectionTarget(input.host, input.port),
      username: (input.username || input.email).trim(),
      password: input.password,
    };
  }

  // Before the server opens a socket: the hostname must point somewhere public.
  await assertPublicImapHost(config.host);

  const folders = await listImapFolders(config).catch(() => {
    throw new Error(
      `Couldn’t sign in to ${config.host}. Check the password and confirm the provider supports secure IMAP on port 993.`
    );
  });
  if (!folders.length) throw new Error("Signed in, but that mailbox returned no folders.");

  if (account) {
    const credentials = pageItems(await base44.asServiceRole.entities.MailCredential.filter(
      { account_id: accountId },
      { limit: 1 }
    ));
    if (credentials[0]) {
      await base44.asServiceRole.entities.MailCredential.update(credentials[0].id, { password: input.password });
    } else {
      await base44.asServiceRole.entities.MailCredential.create({ account_id: accountId, password: input.password });
    }
  } else {
    account = await base44.asServiceRole.entities.MailAccount.create({
      label: input.label.trim() || config.host,
      email: input.email.trim(),
      host: config.host,
      port: config.port,
      username: config.username,
    });
    await base44.asServiceRole.entities.MailCredential.create({
      account_id: account.id,
      password: input.password,
    });
  }

  return {
    source: `imap:${account.id}`,
    label: account.label,
    email: account.email,
    folders: folders.length,
  };
}

export async function disconnectImapAccount(base44, source) {
  const id = String(source).replace(/^imap:/, "");
  const account = await base44.asServiceRole.entities.MailAccount.get(id).catch((error) => {
    if (error?.status === 404) return null;
    throw error;
  });
  if (!account) throw new Error("That mailbox isn’t connected.");

  await deleteImapMailbox(base44.asServiceRole.entities, source, id);

  const { focused, sources } = await getFocus(base44);
  if (focused === source) {
    const next = sources[0];
    await saveFocus(base44, next?.source || "gmail");
  }
  return { disconnected: source };
}

// Called once the visitor's own sign-in has stored their tokens, so the mailbox
// is marked as theirs and Setup Triage can offer its folders.
export async function markProviderConnected(base44, source) {
  const flag = source === "gmail" ? "gmail_connected" : "outlook_connected";
  const setup = await loadSetup(base44);
  if (setup) {
    await base44.asServiceRole.entities.TriageSetup.update(setup.id, { [flag]: true });
  } else {
    await base44.asServiceRole.entities.TriageSetup.create({
      setup_complete: false,
      folder_count: 0,
      focused_source: source,
      [flag]: true,
    });
  }

  return { source, label: SOURCE_LABELS[source] };
}

// Unlinking drops that mailbox's mail, folders, rules and trash for this
// visitor only, then moves the app to a mailbox they still have.
export async function disconnectMailProvider(base44, source) {
  if (String(source).startsWith("imap:")) return disconnectImapAccount(base44, source);

  const setup = await loadSetup(base44);
  if (!setup) throw new Error("That mailbox isn’t connected.");
  const flag = source === "gmail" ? "gmail_connected" : "outlook_connected";
  await deleteMailboxRecords(base44.asServiceRole.entities, source);
  await clearConnection(base44, source);
  await base44.asServiceRole.entities.TriageSetup.update(setup.id, { [flag]: false });

  const { focused, sources } = await getFocus(base44);
  if (focused === source) await saveFocus(base44, sources[0]?.source || "gmail");
  return { disconnected: source };
}