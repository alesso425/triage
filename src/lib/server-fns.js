import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  backfillState as readBackfillState,
  runBackfill as runBackfillBatch,
} from "@/lib/backfill.server";
import { getGmailConnection, renameGmailLabel } from "@/lib/gmail.server";
import { renameImapFolder } from "@/lib/imap.server";
import { getOutlookConnection, renameOutlookFolder } from "@/lib/outlook.server";
import {
  SUGGESTED_FOLDERS,
  applyAutomation,
  clearAnsweredReplies,
  connectImapAccount,
  disconnectMailProvider,
  ensureProviderFolder,
  fileInProvider,
  folderCounts,
  getFocus,
  getSourceEntry,
  getSources,
  hasConnectedMailbox,
  isSetupComplete,
  loadFolders,
  loadSetup,
  providerCache,
  providerFolders,
  refreshSourceFolders,
  restoreFromProvider,
  runSync,
  saveFocus,
  sortGmailFirst,
  syncMailbox,
  tintFor,
  trashInProvider,
  trashSnapshot,
  withImapEntry,
} from "@/lib/mail-core.server";
import { fetchMessageDetail } from "@/lib/message-detail.server";
import { deliverNewMessage, deliverReply } from "@/lib/reply.server";
import { isConfigured } from "@/lib/oauth-tokens.server";
import { visitorClient } from "@/lib/visitor.server";

export const getMailboxes = createServerFn({ method: "GET" })
  .handler(async ({ context }) => {
    const { focused, sources } = await getFocus(visitorClient(context.getBase44()));
    return {
      focused,
      accounts: sources.map((entry) => ({
        source: entry.source,
        label: entry.label,
        name: entry.account?.name || "",
        email: entry.account?.email || "",
        focused: entry.source === focused,
      })),
    };
  });

export const setFocusedMailbox = createServerFn({ method: "POST" })
  .validator(z.object({ source: z.string().min(1).max(60) }))
  .handler(async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const sources = await getSources(base44);
    if (!sources.some((entry) => entry.source === data.source)) {
      throw new Error("That mailbox isn’t connected.");
    }
    await saveFocus(base44, data.source);
    return { focused: data.source };
  });

export const checkMailbox = createServerFn({ method: "POST" })
  .validator(z.object({ source: z.string().min(1).max(60) }))
  .handler(async ({ data, context }) => {
    const sources = await getSources(visitorClient(context.getBase44()));
    const entry = sources.find((item) => item.source === data.source);
    return { connected: Boolean(entry), email: entry?.account?.email || "" };
  });

export const getDashboard = createServerFn({ method: "GET" })
  .handler(async ({ context }) => {
    const base44 = visitorClient(context.getBase44());
    const { focused, sources, setup } = await getFocus(base44);
    const mailbox = sources.find((entry) => entry.source === focused);
    const linked = Boolean(mailbox);

    const [replyPage, trackedPage, replyCount, trackedCount, folders, counts] =
      await Promise.all([
        base44.asServiceRole.entities.MailMessage.filter(
          { source: focused, needs_reply: true },
          { sort: "-received_at", limit: 12 }
        ),
        base44.asServiceRole.entities.MailMessage.filter(
          {
            source: focused,
            needs_reply: false,
            importance: "high",
            tracking_dismissed: { $ne: true },
          },
          { sort: "-received_at", limit: 6 }
        ),
        base44.asServiceRole.entities.MailMessage.count({ source: focused, needs_reply: true }),
        base44.asServiceRole.entities.MailMessage.count({
          source: focused,
          needs_reply: false,
          importance: "high",
          tracking_dismissed: { $ne: true },
        }),
        loadFolders(base44),
        folderCounts(base44, focused),
      ]);

    // The grouped read already carries every folder's total, so the overall
    // count and the filed count come from it instead of two more counts.
    const total = [...counts.values()].reduce((sum, value) => sum + value, 0);
    const filed = total - (counts.get("Inbox") || 0);

    const setupComplete = Boolean(setup?.setup_complete);
    const mailboxFolders = folders.filter(
      (folder) => (folder.source || "outlook") === focused
    );

    const folderList = [];
    for (const folder of mailboxFolders) {
      const count = counts.get(folder.name) || 0;
      if (count > 0) {
        folderList.push({ name: folder.name, tint: folder.tint || "#8A8A85", count });
      }
    }
    folderList.sort((a, b) => b.count - a.count);
    folderList.splice(6);

    // Every folder of the mailbox, for the move menu on a Today reply row.
    const folderOptions = mailboxFolders.map((folder) => ({
      name: folder.name,
      tint: folder.tint || "#8A8A85",
    }));

    const missingAccounts =
      linked && mailboxFolders.length === 0 ? [mailbox?.label || "This mailbox"] : [];

    return {
      connected: linked,
      mailbox: {
        source: focused,
        label: mailbox?.label || "Mailbox",
        email: mailbox?.account?.email || "",
      },
      accounts: sources.map((entry) => entry.source),
      missingAccounts,
      setupComplete,
      replies: replyPage.items ?? [],
      tracked: trackedPage.items ?? [],
      folders: folderList,
      folderOptions,
      stats: { replies: replyCount, tracked: trackedCount, filed, total },
    };
  });

// Whether the app owner's own Google/Microsoft OAuth clients are in place yet.
export const getOAuthSetup = createServerFn({ method: "GET" }).handler(async () => ({
  gmail: isConfigured("gmail"),
  outlook: isConfigured("outlook"),
}));

export const syncInbox = createServerFn({ method: "POST" })
  .handler(async ({ context }) => runSync(visitorClient(context.getBase44())));

export const listMessages = createServerFn({ method: "GET" })
  .validator(
    z.object({
      filter: z.enum(["all", "reply", "important", "filed"]).optional(),
      source: z.string().min(1).max(60).optional(),
      query: z.string().max(120).optional(),
    })
  )
  .handler(async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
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
    const page = await base44.asServiceRole.entities.MailMessage.filter(where, {
      sort: "-received_at",
      limit: 60,
    });
    return page.items ?? [];
  });

export const fileMessage = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string(), folder: z.string().min(1).max(60) }))
  .handler(async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const record = await base44.asServiceRole.entities.MailMessage.get(data.id);
    const entry = await getSourceEntry(base44, record.source || "outlook");

    if (entry && record.external_id) {
      const cache = await providerCache(entry);
      const renamed = await fileInProvider(entry, record, data.folder, cache);
      if (renamed?.external_id) {
        await base44.asServiceRole.entities.MailMessage.update(data.id, { external_id: renamed.external_id });
      }
    }

    // Moving a message into a folder is taking action on it, so it stops
    // waiting for a reply.
    return base44.asServiceRole.entities.MailMessage.update(data.id, {
      folder: data.folder,
      needs_reply: false,
    });
  });

// The message goes to the mailbox's own Trash first; only then does the app
// drop its copy, so nothing is lost if the provider refuses.
export const deleteMessage = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const record = await base44.asServiceRole.entities.MailMessage.get(data.id);
    const entry = await getSourceEntry(base44, record.source || "outlook");
    if (entry && record.external_id) await trashInProvider(entry, record);

    // Trash keeps a copy of the record so the message can be put back later.
    await base44.asServiceRole.entities.MailTrash.create(trashSnapshot(record));
    await base44.asServiceRole.entities.MailMessage.delete(data.id);
    return { deleted: true };
  });

// Trash is a short memory: the last handful of deleted messages, newest first.
const TRASH_LIMIT = 15;

export const getTrash = createServerFn({ method: "GET" })
  .handler(async ({ context }) => {
    const base44 = visitorClient(context.getBase44());
    const { focused, sources } = await getFocus(base44);
    const mailbox = sources.find((entry) => entry.source === focused);
    const page = await base44.asServiceRole.entities.MailTrash.filter(
      { source: focused },
      { sort: "-trashed_at", limit: TRASH_LIMIT }
    );
    return {
      mailbox: { source: focused, label: mailbox?.label || "Mailbox" },
      items: page.items ?? [],
    };
  });

// Puts a deleted message back: the mailbox restores its own copy, and the app
// recreates the record it dropped, so the message lands in the inbox again.
export const restoreTrashedMessage = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const record = await base44.asServiceRole.entities.MailTrash.get(data.id);
    const entry = await getSourceEntry(base44, record.source || "outlook");
    if (!entry) throw new Error("That mailbox isn’t connected any more.");

    const movedId = await restoreFromProvider(entry, record);

    await base44.asServiceRole.entities.MailMessage.create({
      external_id: movedId || record.external_id,
      source: record.source,
      account_email: record.account_email,
      message_id: record.message_id,
      subject: record.subject,
      from_name: record.from_name,
      from_email: record.from_email,
      preview: record.preview,
      summary: record.summary,
      reason: record.reason,
      received_at: record.received_at || undefined,
      web_link: record.web_link,
      is_read: true,
      importance: record.importance || "normal",
      needs_reply: Boolean(record.needs_reply),
      folder: "Inbox",
      classified: true,
    });

    await base44.asServiceRole.entities.MailTrash.delete(data.id);
    return { restored: true };
  });

export const getMessageDetail = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const record = await base44.asServiceRole.entities.MailMessage.get(data.id);
    const entry = await getSourceEntry(base44, record.source || "outlook");
    if (!entry) throw new Error("That mailbox isn’t connected any more.");
    return fetchMessageDetail(entry, record);
  });

export const sendReply = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string(),
      body: z.string().min(1).max(20000),
      cc: z.string().max(600).optional(),
      bcc: z.string().max(600).optional(),
      attachments: z
        .array(z.object({ file_uri: z.string().max(600), name: z.string().max(200) }))
        .max(5)
        .optional(),
    })
  )
  .handler(async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const record = await base44.asServiceRole.entities.MailMessage.get(data.id);
    const entry = await getSourceEntry(base44, record.source || "outlook");
    if (!entry) throw new Error("That mailbox isn’t connected any more.");
    return deliverReply(base44, entry, record, data);
  });

export const sendNewMessage = createServerFn({ method: "POST" })
  .validator(
    z.object({
      to: z.string().min(3).max(600),
      cc: z.string().max(600).optional(),
      bcc: z.string().max(600).optional(),
      subject: z.string().max(200).optional(),
      body: z.string().min(1).max(20000),
      attachments: z
        .array(z.object({ file_uri: z.string().max(600), name: z.string().max(200) }))
        .max(5)
        .optional(),
    })
  )
  .handler(async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const { focused } = await getFocus(base44);
    const entry = await getSourceEntry(base44, focused);
    if (!entry) throw new Error("Connect a mailbox before sending an email.");
    return deliverNewMessage(base44, entry, data);
  });

export const markHandled = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context }) =>
    visitorClient(context.getBase44()).entities.MailMessage.update(data.id, { needs_reply: false })
  );

// Leaving Worth tracking only stops the watching — the message keeps its folder
// and its handled state.
export const dismissTracking = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context }) =>
    visitorClient(context.getBase44()).entities.MailMessage.update(data.id, { tracking_dismissed: true })
  );

export const rerunAutomation = createServerFn({ method: "POST" })
  .handler(async ({ context }) => {
    const base44 = visitorClient(context.getBase44());
    const { focused, sources } = await getFocus(base44);
    const entry = sources.find((item) => item.source === focused);
    if (!entry) return { error: "That mailbox isn’t linked yet." };

    const folders = (await loadFolders(base44)).filter(
      (folder) => (folder.source || "outlook") === focused
    );
    if (!folders.length) return { needsSetup: true };

    // 1. Re-read which folders the account actually has, and repair the mapping.
    const refresh = await refreshSourceFolders(base44, entry);

    // 2. Sync the connection so every new and recent message is accounted for.
    const sync = await syncMailbox(base44, focused);

    // 3. Read the latest 50 again against the current folders and rules.
    const page = await base44.asServiceRole.entities.MailMessage.filter(
      { source: focused },
      { sort: "-received_at", limit: 50 }
    );
    const messages = page.items ?? [];
    const result = messages.length
      ? await withImapEntry(entry, async (session) => {
          const cache = await providerCache(session).catch(() => []);
          return applyAutomation(base44, session, folders, messages, cache, true);
        })
      : { classified: 0, filed: 0 };

    return {
      scanned: messages.length,
      imported: sync.imported || 0,
      repaired: refresh.repaired,
      created: refresh.created,
      ...result,
    };
  });

export const getBackfillState = createServerFn({ method: "GET" })
  .handler(async ({ context }) => readBackfillState(visitorClient(context.getBase44())));

export const runBackfill = createServerFn({ method: "POST" })
  .handler(async ({ context }) => runBackfillBatch(visitorClient(context.getBase44())));

export const renameFolder = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string(), name: z.string().min(1).max(40) }))
  .handler(async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const record = await base44.asServiceRole.entities.MailFolder.get(data.id);
    const nextName = data.name.trim();
    if (!nextName || nextName === record.name) return record;

    const source = record.source || "outlook";

    if (source.startsWith("imap:")) {
      const entry = await getSourceEntry(base44, source);
      if (!entry) throw new Error("That mailbox isn’t connected.");
      const nextPath = await renameImapFolder(
        entry.config,
        record.external_id || record.name,
        nextName
      );
      await base44.asServiceRole.entities.MailMessage.updateMany(
        { source, folder: record.name },
        { $set: { folder: nextName } }
      );
      await base44.asServiceRole.entities.FolderRule.updateMany(
        { target_folder: record.name },
        { $set: { target_folder: nextName } }
      );
      return base44.asServiceRole.entities.MailFolder.update(data.id, {
        name: nextName,
        external_id: nextPath,
      });
    }

    const connection =
      source === "gmail"
        ? await getGmailConnection(base44)
        : await getOutlookConnection(base44);

    if (connection && record.external_id) {
      if (source === "gmail") {
        await renameGmailLabel(connection.accessToken, record.external_id, nextName);
      } else {
        await renameOutlookFolder(connection.accessToken, record.external_id, nextName);
      }
    }

    await base44.asServiceRole.entities.MailMessage.updateMany(
      { source, folder: record.name },
      { $set: { folder: nextName } }
    );

    await base44.asServiceRole.entities.FolderRule.updateMany(
      { target_folder: record.name },
      { $set: { target_folder: nextName } }
    );

    return base44.asServiceRole.entities.MailFolder.update(data.id, { name: nextName });
  });

export const getFolderInbox = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const folder = await base44.asServiceRole.entities.MailFolder.get(data.id).catch((error) => {
      if (error?.status === 404) return null;
      throw error;
    });
    if (!folder) return null;

    const source = folder.source || "outlook";
    const [page, total] = await Promise.all([
      base44.asServiceRole.entities.MailMessage.filter(
        { source, folder: folder.name },
        { sort: "-received_at", limit: 60 }
      ),
      base44.asServiceRole.entities.MailMessage.count({ source, folder: folder.name }),
    ]);

    return {
      folder: { id: folder.id, name: folder.name, source, tint: folder.tint || "#8A8A85" },
      items: page.items ?? [],
      total,
    };
  });

// Where a session should open: a new account has no setup record yet, so it
// starts on Setup Triage; a returning account starts on Today. A setup whose
// mailbox has since been disconnected goes back to Setup as well.
export const getStartTarget = createServerFn({ method: "GET" })
  .handler(async ({ context }) => {
    const base44 = visitorClient(context.getBase44());
    const setup = await loadSetup(base44);
    if (!setup?.setup_complete) return { complete: false, connected: false };
    return { complete: true, connected: await hasConnectedMailbox(base44) };
  });

export const getSetupState = createServerFn({ method: "GET" })
  .handler(async ({ context }) => {
    const base44 = visitorClient(context.getBase44());
    const sources = await getSources(base44);
    const [folders, setupComplete] = await Promise.all([
      loadFolders(base44),
      isSetupComplete(base44),
    ]);

    const accounts = [];
    for (const entry of sortGmailFirst(sources)) {
      const existing = await providerFolders(entry);
      const existingNames = new Set(existing.map((item) => item.name.toLowerCase()));
      accounts.push({
        source: entry.source,
        label: entry.label,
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
  .validator(
    z.object({
      accounts: z
        .array(
          z.object({
            source: z.string().min(1).max(60),
            existing: z.array(z.string()).max(80),
            newFolders: z.array(z.string().min(1).max(40)).max(30),
          })
        )
        .max(5),
    })
  )
  .handler(async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const sources = await getSources(base44);
    const { focused } = await getFocus(base44);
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

    await base44.asServiceRole.entities.MailFolder.deleteMany({});
    if (records.length) await base44.asServiceRole.entities.MailFolder.bulkCreate(records);

    // The linked mailboxes and the triage times survive a folder re-pick.
    const previous = await loadSetup(base44);
    await base44.asServiceRole.entities.TriageSetup.deleteMany({});
    await base44.asServiceRole.entities.TriageSetup.create({
      setup_complete: true,
      folder_count: records.length,
      focused_source: focused,
      gmail_connected: Boolean(previous?.gmail_connected),
      outlook_connected: Boolean(previous?.outlook_connected),
      morning_time: previous?.morning_time,
      morning_last_run: previous?.morning_last_run,
      bedtime_enabled: Boolean(previous?.bedtime_enabled),
      bedtime_time: previous?.bedtime_time,
      bedtime_last_run: previous?.bedtime_last_run,
    });

    return { folderCount: records.length };
  });

export const getFolders = createServerFn({ method: "GET" })
  .handler(async ({ context }) => {
    const base44 = visitorClient(context.getBase44());
    const { focused, sources } = await getFocus(base44);
    const mailbox = sources.find((entry) => entry.source === focused);
    const [allFolders, rulePage] = await Promise.all([
      loadFolders(base44),
      base44.asServiceRole.entities.FolderRule.list("-created_date", 100),
    ]);
    const rawRules = Array.isArray(rulePage) ? rulePage : rulePage?.items ?? [];
    const folders = allFolders.filter((folder) => (folder.source || "outlook") === focused);
    const names = new Set(folders.map((folder) => folder.name));
    const rules = rawRules.filter((rule) => names.has(rule.target_folder));

    const counts = await folderCounts(base44, focused);
    const withCounts = folders.map((folder) => ({
      id: folder.id,
      name: folder.name,
      source: focused,
      label: mailbox?.label || "Mailbox",
      tint: folder.tint || "#8A8A85",
      count: counts.get(folder.name) || 0,
      rules: rules
        .filter((rule) => rule.target_folder === folder.name)
        .map((rule) => ({ id: rule.id, match_value: rule.match_value })),
    }));

    return {
      mailbox: {
        source: focused,
        label: mailbox?.label || "Mailbox",
        email: mailbox?.account?.email || "",
      },
      accounts: [
        {
          source: focused,
          label: mailbox?.label || "Mailbox",
          email: mailbox?.account?.email || "",
          primary: true,
        },
      ],
      folders: withCounts,
      rules,
    };
  });

export const saveRule = createServerFn({ method: "POST" })
  .validator(
    z.object({
      match_value: z.string().min(2).max(80),
      target_folder: z.string().min(1).max(60),
    })
  )
  .handler(async ({ data, context }) =>
    visitorClient(context.getBase44()).entities.FolderRule.create({
      match_value: data.match_value.trim(),
      target_folder: data.target_folder.trim(),
      enabled: true,
      matched_count: 0,
    })
  );

export const toggleRule = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string(), enabled: z.boolean() }))
  .handler(async ({ data, context }) =>
    visitorClient(context.getBase44()).entities.FolderRule.update(data.id, { enabled: data.enabled })
  );

export const deleteRule = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context }) => visitorClient(context.getBase44()).entities.FolderRule.delete(data.id));

export const PAGE_SIZES = [20, 50, 100];

// Every message in the inbox falls into exactly one of these, so the three
// counts always add up to the whole inbox.
const BUCKETS = {
  reply: { needs_reply: true },
  important: { needs_reply: { $ne: true }, importance: "high" },
  unsorted: { needs_reply: { $ne: true }, importance: { $ne: "high" } },
};

function bucketFor(mail) {
  if (mail.needs_reply) return "reply";
  if (mail.importance === "high") return "important";
  return "unsorted";
}

export const getInboxView = createServerFn({ method: "GET" })
  .validator(
    z.object({
      query: z.string().max(120).optional(),
      focusId: z.string().optional(),
      page: z.number().int().min(1).max(5000).optional(),
      pageSize: z.number().int().optional(),
      segment: z.enum(["all", "reply", "important", "unsorted"]).optional(),
    })
  )
  .handler(async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const { focused, sources } = await getFocus(base44);
    const mailbox = sources.find((entry) => entry.source === focused);
    await clearAnsweredReplies(base44, focused, sources);

    const needle = (data?.query || "").trim();
    const pageSize = PAGE_SIZES.includes(data?.pageSize) ? data.pageSize : PAGE_SIZES[0];
    const segment = data?.segment || "all";

    // Only mail still sitting in the inbox needs a decision. Anything already
    // filed is handled, so it stays in its folder instead of this list.
    const base = [{ source: focused }, { folder: "Inbox" }];
    if (needle) {
      base.push({
        $or: [
          { subject: { $regex: needle, $options: "i" } },
          { from_name: { $regex: needle, $options: "i" } },
          { from_email: { $regex: needle, $options: "i" } },
        ],
      });
    }

    // A message opened from Today may not match the active filter, so its page
    // is worked out from how much newer mail sits above it. A message that was
    // already filed isn't in this list at all, so it rides along on top.
    let focusPage = 1;
    let pinned = null;
    if (data?.focusId && !needle && segment === "all") {
      const record = await base44.asServiceRole.entities.MailMessage.get(data.focusId).catch((error) => {
        if (error?.status === 404) return null;
        throw error;
      });
      if (record && record.source === focused) {
        if ((record.folder || "Inbox") === "Inbox") {
          const newer = await base44.asServiceRole.entities.MailMessage.count({
            source: focused,
            folder: "Inbox",
            received_at: { $gt: record.received_at },
          });
          focusPage = Math.floor(newer / pageSize) + 1;
        } else {
          pinned = { ...record, bucket: "pinned" };
        }
      }
    }

    const [counts, filed] = await Promise.all([
      Promise.all(
        Object.values(BUCKETS).map((clause) =>
          base44.asServiceRole.entities.MailMessage.count({ $and: [...base, clause] })
        )
      ),
      base44.asServiceRole.entities.MailMessage.count({ source: focused, folder: { $ne: "Inbox" } }),
    ]);

    const byBucket = { reply: counts[0], important: counts[1], unsorted: counts[2] };
    const total =
      segment === "all" ? counts[0] + counts[1] + counts[2] : byBucket[segment];
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(Math.max(data?.page || focusPage, 1), pageCount);

    const where =
      segment === "all" ? { $and: base } : { $and: [...base, BUCKETS[segment]] };
    const rows = await base44.asServiceRole.entities.MailMessage.filter(
      where,
      "-received_at",
      pageSize,
      (page - 1) * pageSize
    );

    return {
      items: rows.map((mail) => ({ ...mail, bucket: bucketFor(mail) })),
      pinned,
      page,
      pageSize,
      pageCount,
      total,
      filed,
      counts: byBucket,
      mailbox: { source: focused, label: mailbox?.label || "Mailbox" },
      folders: (
        await loadFolders(base44)
      )
        .filter((folder) => (folder.source || "outlook") === focused)
        .map((folder) => ({ name: folder.name, tint: folder.tint || "#8A8A85" })),
    };
  });

export const connectImapMailbox = createServerFn({ method: "POST" })
  .validator(
    z.object({
      label: z.string().min(1).max(40),
      email: z.string().min(3).max(120),
      host: z.string().min(3).max(120),
      port: z.number().int().min(1).max(65535),
      username: z.string().min(1).max(120),
      password: z.string().min(1).max(200),
    })
  )
  .handler(async ({ data, context }) => connectImapAccount(visitorClient(context.getBase44()), data));

// Disconnecting works for every mailbox type and only touches this visitor's
// own mail, folders, rules and trash.
export const disconnectMailbox = createServerFn({ method: "POST" })
  .validator(z.object({ source: z.string().min(1).max(60) }))
  .handler(async ({ data, context }) =>
    disconnectMailProvider(visitorClient(context.getBase44()), data.source)
  );

// The evening run, kept to the hours the Bedtime Triage dropdown offers.
const BEDTIME_START = 18 * 60;
const BEDTIME_END = 23 * 60 + 55;

function minutesOf(value) {
  const [hour, minute] = String(value).split(":").map(Number);
  return hour * 60 + minute;
}

export const getBedtime = createServerFn({ method: "GET" })
  .handler(async ({ context }) => {
    const setup = await loadSetup(visitorClient(context.getBase44()));
    return {
      enabled: Boolean(setup?.bedtime_enabled),
      time: setup?.bedtime_time || "21:00",
      lastRun: setup?.bedtime_last_run || "",
    };
  });

export const saveBedtime = createServerFn({ method: "POST" })
  .validator(z.object({ enabled: z.boolean(), time: z.string().min(4).max(5) }))
  .handler(async ({ data, context }) => {
    const minutes = minutesOf(data.time);
    if (!Number.isFinite(minutes) || minutes < BEDTIME_START || minutes > BEDTIME_END) {
      throw new Error("Choose a time between 6:00 PM and 11:55 PM.");
    }

    const base44 = visitorClient(context.getBase44());
    const setup = await loadSetup(base44);
    if (setup) {
      await base44.asServiceRole.entities.TriageSetup.update(setup.id, {
        bedtime_enabled: data.enabled,
        bedtime_time: data.time,
      });
    } else {
      await base44.asServiceRole.entities.TriageSetup.create({
        setup_complete: false,
        folder_count: 0,
        focused_source: "gmail",
        bedtime_enabled: data.enabled,
        bedtime_time: data.time,
      });
    }

    return { enabled: data.enabled, time: data.time };
  });

// The morning run, kept to the hours the morning dropdown offers. There is no
// switch for it: its notification is turned off in the phone's app settings.
const MORNING_START = 4 * 60;
const MORNING_END = 12 * 60;

export const getMorning = createServerFn({ method: "GET" })
  .handler(async ({ context }) => {
    const setup = await loadSetup(visitorClient(context.getBase44()));
    return { time: setup?.morning_time || "07:00", lastRun: setup?.morning_last_run || "" };
  });

export const saveMorning = createServerFn({ method: "POST" })
  .validator(z.object({ time: z.string().min(4).max(5) }))
  .handler(async ({ data, context }) => {
    const minutes = minutesOf(data.time);
    if (!Number.isFinite(minutes) || minutes < MORNING_START || minutes > MORNING_END) {
      throw new Error("Choose a time between 4:00 AM and 12:00 PM.");
    }

    const base44 = visitorClient(context.getBase44());
    const setup = await loadSetup(base44);
    if (setup) {
      await base44.asServiceRole.entities.TriageSetup.update(setup.id, { morning_time: data.time });
    } else {
      await base44.asServiceRole.entities.TriageSetup.create({
        setup_complete: false,
        folder_count: 0,
        focused_source: "gmail",
        morning_time: data.time,
      });
    }

    return { time: data.time };
  });