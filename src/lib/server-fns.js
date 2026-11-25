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
import { classifyMessages } from "@/lib/triage.server";

const SUGGESTED_FOLDERS = [
  { name: "Clients", purpose: "Client correspondence and account questions" },
  { name: "Contracts", purpose: "Agreements, renewals and signatures" },
  { name: "Finance", purpose: "Invoices, receipts and budget threads" },
  { name: "Team", purpose: "Internal notes from colleagues" },
  { name: "Recruiting", purpose: "Candidates, interviews and offers" },
  { name: "Newsletters", purpose: "Reading, no reply needed" },
];

const TINTS = ["#B4512F", "#8A6A2F", "#3F5B4A", "#5B6B8A", "#7A5B7A", "#4F6B63", "#8A8A85"];

function tintFor(name) {
  let hash = 0;
  for (let index = 0; index < name.length; index += 1) {
    hash = (hash * 31 + name.charCodeAt(index)) % 9973;
  }
  return TINTS[hash % TINTS.length];
}

async function loadFolders(base44) {
  const existing = await base44.entities.MailFolder.list("-created_date", 100);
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

export const getConnectionState = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const connection = await getOutlookConnection(context.getBase44());
    if (!connection) return { connected: false, account: null };
    const account = await fetchAccount(connection.accessToken).catch(() => null);
    return { connected: true, account };
  });

export const getDashboard = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const base44 = context.getBase44();
    const connection = await getOutlookConnection(base44);

    const [replyPage, trackedPage, replyCount, trackedCount, total, filed, folderRows, folders] =
      await Promise.all([
        base44.entities.MailMessage.filter(
          { needs_reply: true },
          { sort: "-received_at", limit: 12 }
        ),
        base44.entities.MailMessage.filter(
          { needs_reply: false, importance: "high" },
          { sort: "-received_at", limit: 6 }
        ),
        base44.entities.MailMessage.count({ needs_reply: true }),
        base44.entities.MailMessage.count({ needs_reply: false, importance: "high" }),
        base44.entities.MailMessage.count({}),
        base44.entities.MailMessage.count({ folder: { $ne: "Inbox" } }),
        base44.entities.MailMessage.aggregate({ groupBy: "folder" }),
        base44.entities.MailFolder.list("-created_date", 50),
      ]);
    const setupComplete = await isSetupComplete(base44);

    const counts = new Map((folderRows?.rows ?? []).map((row) => [row.folder, row.count]));
    const folderList = (Array.isArray(folders) ? folders : []).map((folder) => ({
      name: folder.name,
      tint: folder.tint || "#8A8A85",
      count: counts.get(folder.name) || 0,
    }));

    return {
      connected: Boolean(connection),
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
    const connection = await getOutlookConnection(base44);
    if (!connection) return { connected: false, imported: 0, classified: 0, filed: 0 };

    const accessToken = connection.accessToken;
    const folders = await loadFolders(base44);
    if (!folders.length) {
      return { connected: true, needsSetup: true, imported: 0, classified: 0, filed: 0 };
    }

    let graphFolders = await fetchMailFolders(accessToken).catch(() => []);
    for (const folder of folders) {
      const exists = graphFolders.some(
        (item) => item.displayName?.toLowerCase() === folder.name.toLowerCase()
      );
      if (!exists) {
        const id = await ensureFolder(accessToken, folder.name, graphFolders);
        if (id) graphFolders.push({ id, displayName: folder.name });
      }
    }
    const folderNames = new Map(graphFolders.map((folder) => [folder.id, folder.displayName]));

    const graphMessages = await fetchInboxMessages(accessToken, 50);
    const ids = graphMessages.map((message) => message.id);
    const existingPage = ids.length
      ? await base44.entities.MailMessage.filter({ outlook_id: { $in: ids } }, { limit: 200 })
      : { items: [] };
    const known = new Map((existingPage.items ?? []).map((record) => [record.outlook_id, record]));

    const fresh = graphMessages
      .filter((message) => !known.has(message.id))
      .map((message) => toMessageRecord(message, folderNames));
    const created = fresh.length ? await base44.entities.MailMessage.bulkCreate(fresh) : [];

    const all = [...created, ...(existingPage.items ?? [])];
    const pending = all.filter((record) => !record.classified).slice(0, 30);
    const folderNamesList = folders.map((folder) => folder.name);
    const verdicts = await classifyMessages(base44, pending, folderNamesList);
    if (verdicts.length) await base44.entities.MailMessage.bulkUpdate(verdicts);

    const rulePage = await base44.entities.FolderRule.filter({ enabled: true }, { limit: 100 });
    const rules = rulePage.items ?? [];
    const verdictById = new Map(verdicts.map((verdict) => [verdict.id, verdict]));

    const chosenNames = new Set(folders.map((folder) => folder.name));
    const folderUpdates = [];
    const movedIds = [];
    const tally = new Map();

    for (const record of all) {
      const merged = { ...record, ...(verdictById.get(record.id) || {}) };
      const rule = rules.find((candidate) => matchesRule(merged, candidate));
      const target = rule ? rule.target_folder : merged.suggested_folder;
      if (!target || !chosenNames.has(target) || merged.folder === target) continue;

      folderUpdates.push({ id: record.id, folder: target });
      if (rule) tally.set(rule.id, (tally.get(rule.id) || 0) + 1);

      try {
        const folderId = await ensureFolder(accessToken, target, graphFolders);
        if (folderId) {
          const moved = await moveMessage(accessToken, record.outlook_id, folderId);
          if (moved?.id) movedIds.push({ id: record.id, outlook_id: moved.id });
        }
      } catch {
        // a single failed move should not stop the rest of the sync
      }
    }
    if (folderUpdates.length) await base44.entities.MailMessage.bulkUpdate(folderUpdates);
    if (movedIds.length) await base44.entities.MailMessage.bulkUpdate(movedIds);

    const ruleUpdates = [...tally].map(([id, increment]) => {
      const rule = rules.find((candidate) => candidate.id === id);
      return { id, matched_count: (rule?.matched_count || 0) + increment };
    });
    if (ruleUpdates.length) await base44.entities.FolderRule.bulkUpdate(ruleUpdates);

    return {
      connected: true,
      imported: created.length,
      classified: verdicts.length,
      filed: folderUpdates.length,
    };
  });

export const listMessages = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(
    z.object({
      filter: z.enum(["all", "reply", "important", "filed"]).optional(),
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
    const connection = await getOutlookConnection(base44);

    if (connection && record?.outlook_id) {
      const graphFolders = await fetchMailFolders(connection.accessToken).catch(() => []);
      const folderId = await ensureFolder(connection.accessToken, data.folder, graphFolders);
      if (folderId) {
        const moved = await moveMessage(connection.accessToken, record.outlook_id, folderId);
        if (moved?.id) {
          await base44.entities.MailMessage.update(data.id, { outlook_id: moved.id });
        }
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
    const connection = await getOutlookConnection(base44);
    const outlookFolders = connection
      ? await fetchMailFolders(connection.accessToken).catch(() => [])
      : [];

    const [chosen, setupComplete] = await Promise.all([
      loadFolders(base44),
      isSetupComplete(base44),
    ]);

    const existingNames = new Set(
      outlookFolders.map((folder) => (folder.displayName || "").toLowerCase())
    );

    return {
      connected: Boolean(connection),
      complete: setupComplete,
      outlookFolders: outlookFolders.map((folder) => ({
        id: folder.id,
        name: folder.displayName || "",
        count: folder.totalItemCount || 0,
      })),
      chosen: chosen.map((folder) => folder.name),
      suggestions: SUGGESTED_FOLDERS.map((folder) => folder.name).filter(
        (name) => !existingNames.has(name.toLowerCase())
      ),
    };
  });

export const completeSetup = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      existing: z.array(z.string()).max(80),
      newFolders: z.array(z.string().min(1).max(40)).max(30),
    })
  )
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const connection = await getOutlookConnection(base44);
    const graphFolders = connection
      ? await fetchMailFolders(connection.accessToken).catch(() => [])
      : [];
    const graphByName = new Map(
      graphFolders.map((folder) => [(folder.displayName || "").toLowerCase(), folder])
    );

    const records = [];
    const taken = new Set();

    for (const folder of graphFolders) {
      if (!data.existing.includes(folder.id)) continue;
      const name = folder.displayName || "";
      if (!name || taken.has(name.toLowerCase())) continue;
      taken.add(name.toLowerCase());
      records.push({ name, outlook_id: folder.id, tint: tintFor(name), purpose: "" });
    }

    for (const raw of data.newFolders) {
      const name = raw.trim();
      if (!name || taken.has(name.toLowerCase())) continue;
      taken.add(name.toLowerCase());

      const already = graphByName.get(name.toLowerCase());
      let outlookId = already?.id || "";
      if (!outlookId && connection) {
        outlookId = (await ensureFolder(connection.accessToken, name, graphFolders).catch(() => null)) || "";
        if (outlookId) graphFolders.push({ id: outlookId, displayName: name });
      }
      records.push({ name, outlook_id: outlookId, tint: tintFor(name), purpose: "" });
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
    const folders = await loadFolders(base44);
    const [rows, rulePage] = await Promise.all([
      base44.entities.MailMessage.aggregate({ groupBy: "folder" }),
      base44.entities.FolderRule.list("-created_date", 100),
    ]);
    const counts = new Map((rows?.rows ?? []).map((row) => [row.folder, row.count]));

    return {
      folders: folders.map((folder) => ({
        id: folder.id,
        name: folder.name,
        tint: folder.tint || "#8A8A85",
        purpose: folder.purpose || "",
        count: counts.get(folder.name) || 0,
      })),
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
  .handler(async ({ data, context }) =>
    context.getBase44().entities.FolderRule.delete(data.id)
  );