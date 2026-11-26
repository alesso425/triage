import {
  ensureFolder,
  fetchAccount,
  fetchInboxMessages,
  fetchMailFolders,
  getOutlookConnection,
  moveMessage,
  toMessageRecord,
} from "@/lib/outlook.server";
import {
  ensureGmailLabel,
  fetchGmailAccount,
  fetchGmailInboxMessages,
  fetchGmailLabels,
  fileGmailMessage,
  getGmailConnection,
  threadHasSentReply,
  toGmailMessageRecord,
  unfileGmailMessage,
} from "@/lib/gmail.server";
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

export async function getSources(base44) {
  const [outlook, gmail] = await Promise.all([
    getOutlookConnection(base44).then(async (connection) =>
      connection
        ? {
            source: "outlook",
            connection,
            account: await fetchAccount(connection.accessToken).catch(() => null),
          }
        : null
    ),
    getGmailConnection(base44).then(async (connection) =>
      connection
        ? {
            source: "gmail",
            connection,
            account: await fetchGmailAccount(connection.accessToken).catch(() => null),
          }
        : null
    ),
  ]);
  return [outlook, gmail].filter(Boolean);
}

function gmailId(record) {
  return String(record.external_id || "").replace(/^gmail:/, "");
}

function pageItems(page) {
  return page?.items ?? (Array.isArray(page) ? page : []);
}

export async function loadFolders(base44) {
  return pageItems(await base44.entities.MailFolder.filter({}, { limit: 200 }));
}

export async function loadSetup(base44) {
  const list = pageItems(await base44.entities.TriageSetup.filter({}, { limit: 1 }));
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
    return base44.entities.TriageSetup.update(setup.id, { focused_source: source });
  }
  return base44.entities.TriageSetup.create({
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

export async function providerFolders(entry) {
  const token = entry.connection.accessToken;
  if (entry.source === "gmail") {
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
  const token = entry.connection.accessToken;
  if (entry.source === "gmail") {
    const id = await ensureGmailLabel(token, name, cache);
    if (id && !cache.some((label) => label.id === id)) cache.push({ id, name });
    return id;
  }
  const id = await ensureFolder(token, name, cache);
  if (id && !cache.some((folder) => folder.id === id)) cache.push({ id, displayName: name });
  return id;
}

export async function fileInProvider(entry, record, target, cache) {
  const token = entry.connection.accessToken;
  if (entry.source === "gmail") {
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

async function syncSource(base44, entry, sourceFolders) {
  const token = entry.connection.accessToken;
  const folderNames = new Set(sourceFolders.map((folder) => folder.name));
  const accountEmail = entry.account?.email || "";

  let cache = [];
  let raw = [];

  if (entry.source === "gmail") {
    cache = await fetchGmailLabels(token).catch(() => []);
    for (const folder of sourceFolders) {
      const exists = cache.some(
        (label) => label.name?.toLowerCase() === folder.name.toLowerCase()
      );
      if (!exists) await ensureProviderFolder(entry, folder.name, cache);
    }
    const labelNames = new Map(cache.map((label) => [label.id, label.name]));
    const messages = await fetchGmailInboxMessages(token, 30);
    raw = messages.map((message) => toGmailMessageRecord(message, accountEmail, labelNames));
  } else {
    cache = await fetchMailFolders(token).catch(() => []);
    for (const folder of sourceFolders) {
      const exists = cache.some(
        (item) => item.displayName?.toLowerCase() === folder.name.toLowerCase()
      );
      if (!exists) await ensureProviderFolder(entry, folder.name, cache);
    }
    const folderNamesById = new Map(cache.map((folder) => [folder.id, folder.displayName]));
    const messages = await fetchInboxMessages(token, 40);
    raw = messages.map((message) => toMessageRecord(message, folderNamesById, accountEmail));
  }

  const externalIds = raw.map((record) => record.external_id);
  const existingPage = externalIds.length
    ? await base44.entities.MailMessage.filter(
        { external_id: { $in: externalIds } },
        { limit: 200 }
      )
    : { items: [] };
  const existing = pageItems(existingPage);
  const known = new Set(existing.map((record) => record.external_id));
  const fresh = raw.filter((record) => !known.has(record.external_id));
  const created = fresh.length ? await base44.entities.MailMessage.bulkCreate(fresh) : [];

  const all = [...created, ...existing];
  const result = await applyAutomation(base44, entry, sourceFolders, all, cache, false);

  return { source: entry.source, imported: created.length, ...result };
}

async function unfileInProvider(entry, record, cache) {
  const token = entry.connection.accessToken;
  if (entry.source === "gmail") {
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
  const pending = candidates.slice(0, 30);

  const verdicts = pending.length
    ? await classifyMessages(base44, pending, [...folderNames])
    : [];
  if (verdicts.length) await base44.entities.MailMessage.bulkUpdate(verdicts);

  const verdictById = new Map(verdicts.map((verdict) => [verdict.id, verdict]));
  const rules = pageItems(
    await base44.entities.FolderRule.filter({ enabled: true }, { limit: 100 })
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
      folderUpdates.push({ id: record.id, folder: target });
      if (rule) tally.set(rule.id, (tally.get(rule.id) || 0) + 1);
    } catch {
      // a single failed move should not stop the rest of the sync
    }
  }

  if (folderUpdates.length) await base44.entities.MailMessage.bulkUpdate(folderUpdates);
  if (idUpdates.length) await base44.entities.MailMessage.bulkUpdate(idUpdates);

  const ruleUpdates = [...tally].map(([id, increment]) => {
    const rule = rules.find((candidate) => candidate.id === id);
    return { id, matched_count: (rule?.matched_count || 0) + increment };
  });
  if (ruleUpdates.length) await base44.entities.FolderRule.bulkUpdate(ruleUpdates);

  return { classified: verdicts.length, filed: folderUpdates.length };
}

export async function clearAnsweredReplies(base44, limit = 25) {
  const gmail = (await getSources(base44)).find((entry) => entry.source === "gmail");
  if (!gmail?.connection?.accessToken) return 0;

  const page = await base44.entities.MailMessage.filter(
    { source: "gmail", needs_reply: true },
    { sort: "-received_at", limit }
  );
  const candidates = page.items ?? [];

  const checks = await Promise.all(
    candidates.map(async (mail) => {
      const id = String(mail.external_id || "").replace(/^gmail:/, "");
      const after = new Date(mail.received_at || 0).getTime();
      if (!id || !after) return null;
      const answered = await threadHasSentReply(
        gmail.connection.accessToken,
        id,
        after
      ).catch(() => false);
      return answered ? mail.id : null;
    })
  );

  const answeredIds = checks.filter(Boolean);
  if (answeredIds.length) {
    await base44.entities.MailMessage.updateMany(
      { id: { $in: answeredIds } },
      { $set: { needs_reply: false } }
    );
  }
  return answeredIds.length;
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
    const result = await syncSource(base44, entry, sourceFolders);
    imported += result.imported;
    classified += result.classified;
    filed += result.filed;
    results.push(result);
  }

  const answered = await clearAnsweredReplies(base44);

  return { connected: true, imported, classified, filed, answered, sources: results };
}