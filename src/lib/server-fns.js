import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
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
  toGmailMessageRecord,
} from "@/lib/gmail.server";
import { classifyMessages } from "@/lib/triage.server";

const SOURCE_LABELS = { outlook: "Outlook", gmail: "Gmail" };

const SUGGESTED_FOLDERS = ["Clients", "Contracts", "Finance", "Team", "Recruiting", "Newsletters"];

const TINTS = ["#B4512F", "#8A6A2F", "#3F5B4A", "#5B6B8A", "#7A5B7A", "#4F6B63", "#8A8A85"];

function tintFor(name) {
  let hash = 0;
  for (let index = 0; index < name.length; index += 1) {
    hash = (hash * 31 + name.charCodeAt(index)) % 9973;
  }
  return TINTS[hash % TINTS.length];
}

async function getSources(base44) {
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

function sortGmailFirst(sources) {
  return sources
    .slice()
    .sort((a, b) => (a.source === "gmail" ? -1 : b.source === "gmail" ? 1 : 0));
}

async function loadFolders(base44) {
  const existing = await base44.entities.MailFolder.list("-created_date", 200);
  return Array.isArray(existing) ? existing : existing?.items ?? [];
}

async function isSetupComplete(base44) {
  const records = await base44.entities.TriageSetup.list("-created_date", 1);
  const list = Array.isArray(records) ? records : records?.items ?? [];
  return Boolean(list[0]?.setup_complete);
}

function matchesRule(record, rule) {
  const needle = String(rule.match_value || "").toLowerCase().trim();
  if (!needle) return false;
  const haystack = [record.from_email, record.from_name, record.subject, record.preview]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return haystack.includes(needle);
}

async function providerFolders(entry) {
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

async function ensureProviderFolder(entry, name, cache) {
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

async function fileInProvider(entry, record, target, cache) {
  const token = entry.connection.accessToken;
  if (entry.source === "gmail") {
    const labelId = await ensureProviderFolder(entry, target, cache);
    if (!labelId) return null;
    await fileGmailMessage(token, record.external_id, labelId);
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
      const exists = cache.some((label) => label.name?.toLowerCase() === folder.name.toLowerCase());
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
  const known = new Set((existingPage.items ?? []).map((record) => record.external_id));
  const fresh = raw.filter((record) => !known.has(record.external_id));
  const created = fresh.length ? await base44.entities.MailMessage.bulkCreate(fresh) : [];

  const all = [...created, ...(existingPage.items ?? [])];
  const pending = all.filter((record) => !record.classified).slice(0, 30);
  const verdicts = await classifyMessages(base44, pending, [...folderNames]);
  if (verdicts.length) await base44.entities.MailMessage.bulkUpdate(verdicts);

  const verdictById = new Map(verdicts.map((verdict) => [verdict.id, verdict]));
  const rulePage = await base44.entities.FolderRule.filter({ enabled: true }, { limit: 100 });
  const rules = rulePage.items ?? [];

  const folderUpdates = [];
  const idUpdates = [];
  const tally = new Map();

  for (const record of all) {
    const merged = { ...record, ...(verdictById.get(record.id) || {}) };
    const rule = rules.find((candidate) => matchesRule(merged, candidate));
    const target = rule ? rule.target_folder : merged.suggested_folder;
    if (!target || !folderNames.has(target) || merged.folder === target) continue;

    folderUpdates.push({ id: record.id, folder: target });
    if (rule) tally.set(rule.id, (tally.get(rule.id) || 0) + 1);

    try {
      const renamed = await fileInProvider(entry, record, target, cache);
      if (renamed?.external_id) idUpdates.push({ id: record.id, external_id: renamed.external_id });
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

  return { source: entry.source, imported: created.length, classified: verdicts.length, filed: folderUpdates.length };
}

export const getConnectionState = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const sources = await getSources(context.getBase44());
    return {
      accounts: sortGmailFirst(sources).map((entry) => ({
        source: entry.source,
        label: SOURCE_LABELS[entry.source],
        name: entry.account?.name || "",
        email: entry.account?.email || "",
        primary: entry.source === "gmail",
      })),
    };
  });

export const getDashboard = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const base44 = context.getBase44();
    const sources = await getSources(base44);
    const gmailLinked = sources.some((entry) => entry.source === "gmail");

    const [replyPage, trackedPage, replyCount, trackedCount, total, filed, folders] =
      await Promise.all([
        base44.entities.MailMessage.filter(
          { source: "gmail", needs_reply: true },
          { sort: "-received_at", limit: 12 }
        ),
        base44.entities.MailMessage.filter(
          { source: "gmail", needs_reply: false, importance: "high" },
          { sort: "-received_at", limit: 6 }
        ),
        base44.entities.MailMessage.count({ source: "gmail", needs_reply: true }),
        base44.entities.MailMessage.count({
          source: "gmail",
          needs_reply: false,
          importance: "high",
        }),
        base44.entities.MailMessage.count({ source: "gmail" }),
        base44.entities.MailMessage.count({ source: "gmail", folder: { $ne: "Inbox" } }),
        loadFolders(base44),
      ]);

    const setupComplete = await isSetupComplete(base44);

    const gmailFolders = folders.filter(
      (folder) => (folder.source || "outlook") === "gmail"
    );

    const folderList = [];
    for (const folder of gmailFolders) {
      folderList.push({
        name: folder.name,
        tint: folder.tint || "#8A8A85",
        count: await base44.entities.MailMessage.count({
          folder: folder.name,
          source: "gmail",
        }),
      });
    }

    const missingAccounts =
      gmailLinked && gmailFolders.length === 0 ? [SOURCE_LABELS.gmail] : [];

    return {
      connected: gmailLinked,
      accounts: sources.map((entry) => entry.source),
      missingAccounts,
      setupComplete,
      replies: replyPage.items ?? [],
      tracked: trackedPage.items ?? [],
      folders: folderList,
      stats: { replies: replyCount, tracked: trackedCount, filed, total },
    };
  });

export const syncInbox = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const base44 = context.getBase44();
    const sources = await getSources(base44);
    if (!sources.length) return { connected: false, imported: 0, classified: 0, filed: 0, sources: [] };

    const folders = await loadFolders(base44);
    if (!folders.length) {
      return { connected: true, needsSetup: true, imported: 0, classified: 0, filed: 0, sources: [] };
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

    return { connected: true, imported, classified, filed, sources: results };
  });

export const listMessages = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(
    z.object({
      filter: z.enum(["all", "reply", "important", "filed"]).optional(),
      source: z.enum(["outlook", "gmail"]).optional(),
      query: z.string().max(120).optional(),
    })
  )
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const filter = data?.filter || "all";
    const needle = (data?.query || "").trim();

    const conditions = [];
    if (filter === "reply") conditions.push({ needs_reply: true });
    if (filter === "important") conditions.push({ importance: "high" });
    if (filter === "filed") conditions.push({ folder: { $ne: "Inbox" } });
    conditions.push({ source: data?.source || "gmail" });
    if (needle) {
      conditions.push({
        $or: [
          { subject: { $regex: needle, $options: "i" } },
          { from_name: { $regex: needle, $options: "i" } },
          { from_email: { $regex: needle, $options: "i" } },
        ],
      });
    }

    const where =
      conditions.length === 0 ? {} : conditions.length === 1 ? conditions[0] : { $and: conditions };
    const page = await base44.entities.MailMessage.filter(where, {
      sort: "-received_at",
      limit: 60,
    });
    return page.items ?? [];
  });

export const fileMessage = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string(), folder: z.string().min(1).max(60) }))
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const record = await base44.entities.MailMessage.get(data.id);
    const source = record.source || "outlook";
    const entry = {
      source,
      connection:
        source === "gmail"
          ? await getGmailConnection(base44)
          : await getOutlookConnection(base44),
      account: null,
    };

    if (entry.connection && record.external_id) {
      const cache = await providerFolders(entry);
      const renamed = await fileInProvider(entry, record, data.folder, cache);
      if (renamed?.external_id) {
        await base44.entities.MailMessage.update(data.id, { external_id: renamed.external_id });
      }
    }

    return base44.entities.MailMessage.update(data.id, { folder: data.folder });
  });

export const markHandled = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context }) =>
    context.getBase44().entities.MailMessage.update(data.id, { needs_reply: false })
  );

export const getSetupState = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const base44 = context.getBase44();
    const sources = await getSources(base44);
    const [folders, setupComplete] = await Promise.all([
      loadFolders(base44),
      isSetupComplete(base44),
    ]);

    const accounts = [];
    for (const entry of sources) {
      const existing = await providerFolders(entry);
      const existingNames = new Set(existing.map((item) => item.name.toLowerCase()));
      accounts.push({
        source: entry.source,
        label: SOURCE_LABELS[entry.source],
        email: entry.account?.email || "",
        existing,
        chosen: folders
          .filter((folder) => (folder.source || "outlook") === entry.source)
          .map((folder) => folder.name),
        suggestions: SUGGESTED_FOLDERS.filter((name) => !existingNames.has(name.toLowerCase())),
      });
    }

    return { complete: setupComplete, accounts };
  });

export const completeSetup = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      accounts: z
        .array(
          z.object({
            source: z.enum(["outlook", "gmail"]),
            existing: z.array(z.string()).max(80),
            newFolders: z.array(z.string().min(1).max(40)).max(30),
          })
        )
        .max(5),
    })
  )
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const sources = await getSources(base44);
    const records = [];

    for (const selection of data.accounts) {
      const entry = sources.find((item) => item.source === selection.source);
      if (!entry) continue;

      const existing = await providerFolders(entry);
      const cache = await providerFolders(entry);
      const byId = new Map(existing.map((item) => [item.id, item.name]));
      const taken = new Set();

      for (const id of selection.existing) {
        const name = byId.get(id);
        if (!name || taken.has(name.toLowerCase())) continue;
        taken.add(name.toLowerCase());
        records.push({
          name,
          source: entry.source,
          external_id: id,
          tint: tintFor(name),
          purpose: "",
        });
      }

      for (const raw of selection.newFolders) {
        const name = raw.trim();
        if (!name || taken.has(name.toLowerCase())) continue;
        taken.add(name.toLowerCase());
        const existingMatch = existing.find(
          (item) => item.name.toLowerCase() === name.toLowerCase()
        );
        const id = existingMatch?.id || (await ensureProviderFolder(entry, name, cache)) || "";
        records.push({
          name,
          source: entry.source,
          external_id: id,
          tint: tintFor(name),
          purpose: "",
        });
      }
    }

    await base44.entities.MailFolder.deleteMany({ created_by_id: context.user.id });
    if (records.length) await base44.entities.MailFolder.bulkCreate(records);

    await base44.entities.TriageSetup.deleteMany({ created_by_id: context.user.id });
    await base44.entities.TriageSetup.create({
      setup_complete: true,
      folder_count: records.length,
    });

    return { folderCount: records.length };
  });

export const getFolders = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const base44 = context.getBase44();
    const sources = await getSources(base44);
    const [folders, rulePage] = await Promise.all([
      loadFolders(base44),
      base44.entities.FolderRule.list("-created_date", 100),
    ]);

    const withCounts = await Promise.all(
      folders.map(async (folder) => {
        const source = folder.source || "outlook";
        const count = await base44.entities.MailMessage.count({
          folder: folder.name,
          source,
        });
        return {
          id: folder.id,
          name: folder.name,
          source,
          label: SOURCE_LABELS[source] || source,
          tint: folder.tint || "#8A8A85",
          count,
        };
      })
    );

    return {
      accounts: sortGmailFirst(sources).map((entry) => ({
        source: entry.source,
        label: SOURCE_LABELS[entry.source],
        email: entry.account?.email || "",
        primary: entry.source === "gmail",
      })),
      folders: withCounts,
      rules: Array.isArray(rulePage) ? rulePage : rulePage?.items ?? [],
    };
  });

export const saveRule = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      match_value: z.string().min(2).max(80),
      target_folder: z.string().min(1).max(60),
    })
  )
  .handler(async ({ data, context }) =>
    context.getBase44().entities.FolderRule.create({
      match_value: data.match_value.trim(),
      target_folder: data.target_folder.trim(),
      enabled: true,
      matched_count: 0,
    })
  );

export const toggleRule = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string(), enabled: z.boolean() }))
  .handler(async ({ data, context }) =>
    context.getBase44().entities.FolderRule.update(data.id, { enabled: data.enabled })
  );

export const deleteRule = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context }) => context.getBase44().entities.FolderRule.delete(data.id));