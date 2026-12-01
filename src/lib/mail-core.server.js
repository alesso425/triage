import {
  ensureFolder,
  fetchAccount,
  fetchInboxMessages,
  fetchInboxOlderPage,
  fetchMailFolders,
  getOutlookConnection,
  moveMessage,
  outlookInboxTotal,
  toMessageRecord,
} from "@/lib/outlook.server";
import {
  ensureGmailLabel,
  fetchGmailAccount,
  fetchGmailInboxMessages,
  fetchGmailLabels,
  fetchGmailOlderPage,
  fileGmailMessage,
  getGmailConnection,
  gmailInboxTotal,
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
import { classifyMessages } from "@/lib/triage.server";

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

export function sortGmailFirst(sources) {
  return sources
    .slice()
    .sort((a, b) => (a.source === "gmail" ? -1 : b.source === "gmail" ? 1 : 0));
}

// Gmail and Outlook are the app's own connections: a visitor sees one only
// after linking it from Setup Triage, so a new visitor starts with nothing.
export async function getSources(base44) {
  const setup = await loadSetup(base44);
  const [outlook, gmail, imap] = await Promise.all([
    setup?.outlook_connected
      ? getOutlookConnection(base44).then(async (connection) =>
          connection
            ? {
                source: "outlook",
                provider: "outlook",
                label: SOURCE_LABELS.outlook,
                connection,
                account: await fetchAccount(connection.accessToken).catch(() => null),
              }
            : null
        )
      : null,
    setup?.gmail_connected
      ? getGmailConnection(base44).then(async (connection) =>
          connection
            ? {
                source: "gmail",
                provider: "gmail",
                label: SOURCE_LABELS.gmail,
                connection,
                account: await fetchGmailAccount(connection.accessToken).catch(() => null),
              }
            : null
        )
      : null,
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

  return accounts
    .filter((account) => passwordById.has(account.id))
    .map((account) => ({
      source: `imap:${account.id}`,
      provider: "imap",
      label: account.label || "IMAP",
      account: { name: account.label || "", email: account.email || "" },
      config: {
        host: account.host,
        port: account.port || 993,
        username: account.username || account.email,
        password: passwordById.get(account.id),
      },
    }));
}

// Whether a mailbox is still connected, without asking the provider for its
// account details — cheap enough to run before a page opens.
export async function hasConnectedMailbox(base44) {
  const setup = await loadSetup(base44);
  if (setup?.gmail_connected || setup?.outlook_connected) return true;
  const imapCount = await base44.asServiceRole.entities.MailAccount.count({});
  return imapCount > 0;
}

export async function getSourceEntry(base44, source) {
  const sources = await getSources(base44);
  return sources.find((entry) => entry.source === source) || null;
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
      ? await imapFoldersOn(entry.client).catch(() => [])
      : await listImapFolders(entry.config).catch(() => []);
    return folders.map((folder) => ({ id: folder.path, displayName: folder.name }));
  }
  const token = entry.connection.accessToken;
  return entry.provider === "gmail"
    ? fetchGmailLabels(token).catch(() => [])
    : fetchMailFolders(token).catch(() => []);
}

export async function providerFolders(entry) {
  if (entry.provider === "imap") {
    const folders = await listImapFolders(entry.config).catch(() => []);
    return folders.map((folder) => ({ id: folder.path, name: folder.name, count: 0 }));
  }
  const token = entry.connection.accessToken;
  if (entry.provider === "gmail") {
    const labels = await fetchGmailLabels(token).catch(() => []);
    return labels.map((label) => ({ id: label.id, name: label.name, count: 0 }));
  }
  const folders = await fetchMailFolders(token).catch(() => []);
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
    const cache = await providerCache(session).catch(() => []);
    // An unreadable folder list means the account didn't answer — never create
    // anything from that, it would only duplicate what is already there.
    if (!cache.length) return { repaired: 0, created: 0 };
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
    if (!path) return null;
    const uid = String(record.external_id || "").split(":").pop();
    if (entry.client) await moveImapMessageOn(entry.client, uid, path);
    else await moveImapMessage(entry.config, uid, path);
    return null;
  }
  const token = entry.connection.accessToken;
  if (entry.provider === "gmail") {
    const labelId = await ensureProviderFolder(entry, target, cache);
    if (!labelId) return null;
    await fileGmailMessage(token, gmailId(record), labelId);
    return null;
  }
  const folderId = await ensureProviderFolder(entry, target, cache);
  if (!folderId) return null;
  const moved = await moveMessage(token, record.external_id, folderId);
  return moved?.id ? { external_id: moved.id } : null;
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
    await restoreImapMessage(entry.config, "Trash", record.message_id);
    return null;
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

  let cache = [];
  let raw = [];

  if (entry.provider === "gmail") {
    const token = entry.connection.accessToken;
    cache = await fetchGmailLabels(token).catch(() => []);
    for (const folder of sourceFolders) {
      const exists = cache.some(
        (label) => label.name?.toLowerCase() === folder.name.toLowerCase()
      );
      if (!exists) await ensureProviderFolder(entry, folder.name, cache);
    }
    const labelNames = new Map(cache.map((label) => [label.id, label.name]));
    const messages = await fetchGmailInboxMessages(token, 50);
    raw = messages.map((message) => toGmailMessageRecord(message, accountEmail, labelNames));
  } else {
    const token = entry.connection.accessToken;
    cache = await fetchMailFolders(token).catch(() => []);
    for (const folder of sourceFolders) {
      const exists = cache.some(
        (item) => item.displayName?.toLowerCase() === folder.name.toLowerCase()
      );
      if (!exists) await ensureProviderFolder(entry, folder.name, cache);
    }
    const folderNamesById = new Map(cache.map((folder) => [folder.id, folder.displayName]));
    const messages = await fetchInboxMessages(token, 50);
    raw = messages.map((message) => toMessageRecord(message, folderNamesById, accountEmail));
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
  const answered = await clearAnsweredReplies(base44, source);
  return { connected: true, answered, ...result };
}

export async function finishSync(base44, entry, sourceFolders, raw, cache) {
  const externalIds = raw.map((record) => record.external_id);
  const existingPage = externalIds.length
    ? await base44.asServiceRole.entities.MailMessage.filter(
        { source: entry.source, external_id: { $in: externalIds } },
        { limit: 200 }
      )
    : { items: [] };
  const existing = pageItems(existingPage);
  const known = new Set(existing.map((record) => record.external_id));
  const fresh = raw.filter((record) => !known.has(record.external_id));
  const created = fresh.length ? await base44.asServiceRole.entities.MailMessage.bulkCreate(fresh) : [];

  const all = [...created, ...existing];
  const result = await applyAutomation(base44, entry, sourceFolders, all, cache, false);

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
    await restoreImapMessage(entry.config, folder?.id || record.folder, record.message_id);
    return null;
  }
  const token = entry.connection.accessToken;
  if (entry.provider === "gmail") {
    const label = cache.find(
      (item) => item.name?.toLowerCase() === String(record.folder).toLowerCase()
    );
    if (!label) return null;
    await unfileGmailMessage(token, gmailId(record), label.id);
    return null;
  }
  const inbox = cache.find((item) => item.displayName?.toLowerCase() === "inbox");
  if (!inbox) return null;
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
  const rules = pageItems(
    await base44.asServiceRole.entities.FolderRule.filter({ enabled: true }, { limit: 100 })
  );

  const folderUpdates = [];
  const idUpdates = [];
  const tally = new Map();

  for (const record of messages) {
    const merged = { ...record, ...(verdictById.get(record.id) || {}) };
    const rule = rules.find((candidate) => matchesRule(merged, candidate));
    const target = rule ? rule.target_folder : merged.suggested_folder;

    if (!target) {
      // A full re-run also returns anything that no longer fits a folder to the inbox.
      if (!reclassify || !merged.folder || merged.folder === "Inbox") continue;
      try {
        const restored = await unfileInProvider(entry, merged, cache);
        if (restored?.external_id) {
          idUpdates.push({ id: record.id, external_id: restored.external_id });
        }
        folderUpdates.push({ id: record.id, folder: "Inbox" });
      } catch {
        // leave it where it is if the move back fails
      }
      continue;
    }

    if (!folderNames.has(target) || merged.folder === target) continue;

    try {
      const renamed = await fileInProvider(entry, record, target, cache);
      if (renamed?.external_id) idUpdates.push({ id: record.id, external_id: renamed.external_id });
      // Filed mail is dealt with: it leaves the inbox list instead of sitting
      // there waiting for a reply that is no longer owed.
      folderUpdates.push({ id: record.id, folder: target, needs_reply: false });
      if (rule) tally.set(rule.id, (tally.get(rule.id) || 0) + 1);
    } catch {
      // a single failed move should not stop the rest of the sync
    }
  }

  if (folderUpdates.length) await base44.asServiceRole.entities.MailMessage.bulkUpdate(folderUpdates);
  if (idUpdates.length) await base44.asServiceRole.entities.MailMessage.bulkUpdate(idUpdates);

  const ruleUpdates = [...tally].map(([id, increment]) => {
    const rule = rules.find((candidate) => candidate.id === id);
    return { id, matched_count: (rule?.matched_count || 0) + increment };
  });
  if (ruleUpdates.length) await base44.asServiceRole.entities.FolderRule.bulkUpdate(ruleUpdates);

  return { classified: verdicts.length, filed: folderUpdates.length };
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
      ).catch(() => false);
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
  const answered = await imapAnsweredIds(entry.config, candidates).catch(() => []);
  return markAnswered(base44, answered);
}

export async function runSync(base44) {
  const sources = await getSources(base44);
  if (!sources.length) {
    return { connected: false, imported: 0, classified: 0, filed: 0, sources: [] };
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

  for (const entry of sources) {
    const sourceFolders = folders.filter(
      (folder) => (folder.source || "outlook") === entry.source
    );
    if (!sourceFolders.length) continue;
    await refreshSourceFolders(base44, entry);
    const result = await syncSource(base44, entry, sourceFolders);
    imported += result.imported;
    classified += result.classified;
    filed += result.filed;
    results.push(result);
  }

  const answered = await clearAnsweredReplies(base44);

  return { connected: true, imported, classified, filed, answered, sources: results };
}

// Signs in, confirms the server answers, then stores the mailbox. The password
// goes to a record only the server reads; the browser never gets it back.
export async function connectImapAccount(base44, input) {
  const host = input.host.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/.test(host)) {
    throw new Error("Enter the mail server name, for example imap.example.com.");
  }

  const config = {
    host,
    port: Number(input.port) || 993,
    username: (input.username || input.email).trim(),
    password: input.password,
  };

  const folders = await listImapFolders(config).catch((error) => {
    throw new Error(
      `Couldn’t sign in to ${config.host}. Check the password (some providers need an app password) — ${error?.message || "the server refused the connection"}`
    );
  });
  if (!folders.length) throw new Error("Signed in, but that mailbox returned no folders.");

  const account = await base44.asServiceRole.entities.MailAccount.create({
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

  return {
    source: `imap:${account.id}`,
    label: account.label,
    email: account.email,
    folders: folders.length,
  };
}

export async function disconnectImapAccount(base44, source) {
  const id = String(source).replace(/^imap:/, "");
  const account = await base44.asServiceRole.entities.MailAccount.get(id).catch(() => null);
  if (!account) throw new Error("That mailbox isn’t connected.");

  await base44.asServiceRole.entities.MailMessage.deleteMany({ source });
  await base44.asServiceRole.entities.MailFolder.deleteMany({ source });
  await base44.asServiceRole.entities.MailTrash.deleteMany({ source });
  await base44.asServiceRole.entities.MailBackfill.deleteMany({ source });
  await base44.asServiceRole.entities.MailCredential.deleteMany({ account_id: id });
  await base44.asServiceRole.entities.MailAccount.delete(id);

  const { focused, sources } = await getFocus(base44);
  if (focused === source) {
    const next = sources[0];
    await saveFocus(base44, next?.source || "gmail");
  }
  return { disconnected: source };
}

// Linking Gmail or Outlook is what marks the mailbox as this visitor's own:
// from then on its mail, folders and rules are theirs alone.
export async function connectMailProvider(base44, source) {
  const connection =
    source === "gmail" ? await getGmailConnection(base44) : await getOutlookConnection(base44);
  if (!connection) {
    throw new Error(`${SOURCE_LABELS[source] || "That mailbox"} isn’t available to link yet.`);
  }

  const account =
    source === "gmail"
      ? await fetchGmailAccount(connection.accessToken).catch(() => null)
      : await fetchAccount(connection.accessToken).catch(() => null);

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

  return { source, label: SOURCE_LABELS[source], email: account?.email || "" };
}

// Unlinking drops that mailbox's mail, folders, rules and trash for this
// visitor only, then moves the app to a mailbox they still have.
export async function disconnectMailProvider(base44, source) {
  if (String(source).startsWith("imap:")) return disconnectImapAccount(base44, source);

  const setup = await loadSetup(base44);
  if (!setup) throw new Error("That mailbox isn’t connected.");
  const flag = source === "gmail" ? "gmail_connected" : "outlook_connected";
  await base44.asServiceRole.entities.TriageSetup.update(setup.id, { [flag]: false });

  await base44.asServiceRole.entities.MailMessage.deleteMany({ source });
  await base44.asServiceRole.entities.MailFolder.deleteMany({ source });
  await base44.asServiceRole.entities.MailTrash.deleteMany({ source });
  await base44.asServiceRole.entities.MailBackfill.deleteMany({ source });

  const { focused, sources } = await getFocus(base44);
  if (focused === source) await saveFocus(base44, sources[0]?.source || "gmail");
  return { disconnected: source };
}