import {
  archiveInProvider,
  clearAnsweredReplies,
  fileInProvider,
  folderCounts,
  getFocus,
  getSourceEntry,
  getSources,
  loadFolders,
  providerCache,
  restoreFromProvider,
  searchInboxContent,
  setMessageReadState as updateReadState,
  trashInProvider,
  trashSnapshot,
} from "@/lib/mail-core.server";
import { assertOwnedAttachments } from "@/lib/attachments.server";
import { fetchMessageDetail } from "@/lib/message-detail.server";
import { consumeUsage } from "@/lib/rate-limit.server";
import {
  deleteProviderDraft,
  deliverNewMessage,
  deliverReply,
  saveProviderDraft,
} from "@/lib/reply.server";
import { restoreMailboxMessage } from "@/lib/mailbox-restore";
import { getRuleSuggestions } from "@/lib/rule-suggestions.server";
import { getUnsubscribeSuggestions } from "@/lib/unsubscribe.server";
import { visitorClient } from "@/lib/visitor.server";

// Today looks a week back: important mail keeps mattering after it is filed.
const IMPORTANT_WINDOW_DAYS = 7;
const IMPORTANT_LIMIT = 8;

export const getMailboxes = async ({ context }) => {
    const base44 = visitorClient(context.getBase44());
    const { focused, sources } = await getFocus(base44);
    const accounts = await Promise.all(
      sources.map(async (entry) => ({
        source: entry.source,
        label: entry.label,
        name: entry.account?.name || "",
        email: entry.account?.email || "",
        error: entry.error || "",
        focused: entry.source === focused,
        importantCount: await base44.asServiceRole.entities.MailMessage.count({
          source: entry.source,
          folder: "Inbox",
          ...BUCKETS.important,
        }),
      }))
    );
    return {
      focused,
      accounts,
    };
  };

export const getDashboard = async ({ context }) => {
    const base44 = visitorClient(context.getBase44());
    const { focused, sources, setup } = await getFocus(base44);
    const mailbox = sources.find((entry) => entry.source === focused);
    const linked = Boolean(mailbox);
    const importantSince = new Date(
      Date.now() - IMPORTANT_WINDOW_DAYS * 24 * 60 * 60 * 1000
    ).toISOString();
    // Importance is read across every folder, so a message Triage already sorted
    // still shows up here instead of only the ones still sitting in the inbox.
    const importantWhere = {
      source: focused,
      importance: "high",
      received_at: { $gte: importantSince },
    };

    const [
      replyPage,
      trackedPage,
      replyCount,
      trackedCount,
      unreadCount,
      unsortedCount,
      draftCount,
      folders,
      counts,
      importantPage,
      importantCount,
    ] =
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
        base44.asServiceRole.entities.MailMessage.count({
          source: focused,
          folder: "Inbox",
          is_read: false,
        }),
        base44.asServiceRole.entities.MailMessage.count({
          source: focused,
          folder: "Inbox",
          needs_reply: { $ne: true },
          importance: { $ne: "high" },
        }),
        base44.asServiceRole.entities.MailDraft.count({ source: focused }),
        loadFolders(base44),
        folderCounts(base44, focused),
        base44.asServiceRole.entities.MailMessage.filter(importantWhere, {
          sort: "-received_at",
          limit: IMPORTANT_LIMIT,
        }),
        base44.asServiceRole.entities.MailMessage.count(importantWhere),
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

    const [suggestions, unsubscribe] = linked
      ? await Promise.all([
          getRuleSuggestions(base44, focused, setup, mailboxFolders),
          getUnsubscribeSuggestions(base44, focused, setup),
        ])
      : [[], []];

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
      important: importantPage.items ?? [],
      importantTotal: importantCount,
      suggestions,
      unsubscribe,
      nativeRulesSupported: Boolean(mailbox && mailbox.provider !== "imap"),
      folders: folderList,
      folderOptions,
      sync: {
        lastSyncAt: setup?.last_sync_at || "",
        error: setup?.last_sync_error || "",
        timezone: setup?.timezone || "America/New_York",
      },
      stats: {
        replies: replyCount,
        tracked: trackedCount,
        important: importantCount,
        unread: unreadCount,
        unsorted: unsortedCount,
        drafts: draftCount,
        filed,
        total,
      },
    };
  };

// Whether the app owner's own Google/Microsoft OAuth clients are in place yet.
export const listMessages = async ({ data, context }) => {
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
  };

export const fileMessage = async ({ data, context }) =>
    fileMessageRecord(visitorClient(context.getBase44()), data.id, data.folder);

async function fileMessageRecord(base44, id, folder) {
  const record = await base44.asServiceRole.entities.MailMessage.get(id);
  const entry = await getSourceEntry(base44, record.source || "outlook");
  if (entry && record.external_id) {
    const cache = await providerCache(entry);
    const moved = await fileInProvider(entry, record, folder, cache);
    if (moved?.external_id) {
      await base44.asServiceRole.entities.MailMessage.update(id, {
        external_id: moved.external_id,
      });
    }
  }
  return base44.asServiceRole.entities.MailMessage.update(id, {
    folder,
    needs_reply: false,
  });
}

// The message goes to the mailbox's own Trash first; only then does the app
// drop its copy, so nothing is lost if the provider refuses.
export const deleteMessage = async ({ data, context }) =>
    deleteMessageRecord(visitorClient(context.getBase44()), data.id);

async function deleteMessageRecord(base44, id) {
  const record = await base44.asServiceRole.entities.MailMessage.get(id);
  const entry = await getSourceEntry(base44, record.source || "outlook");
  if (entry && record.external_id) await trashInProvider(entry, record);
  await base44.asServiceRole.entities.MailTrash.create(trashSnapshot(record));
  await base44.asServiceRole.entities.MailMessage.delete(id);
  return { deleted: true };
}

export const archiveMessage = async ({ data, context }) =>
    archiveMessageRecord(visitorClient(context.getBase44()), data.id);

async function archiveMessageRecord(base44, id) {
  const record = await base44.asServiceRole.entities.MailMessage.get(id);
  const moved = await archiveInProvider(base44, record);
  const source = record.source || "outlook";
  const folders = (await loadFolders(base44)).filter(
    (folder) => (folder.source || "outlook") === source
  );
  const archiveFolder = folders.find(
    (folder) => folder.name.toLowerCase() === "archive"
  );
  if (archiveFolder) {
    if (archiveFolder.external_id !== moved?.archive_folder_id) {
      await base44.asServiceRole.entities.MailFolder.update(archiveFolder.id, {
        external_id: moved?.archive_folder_id || "",
      });
    }
  } else {
    await base44.asServiceRole.entities.MailFolder.create({
      source,
      name: "Archive",
      external_id: moved?.archive_folder_id || "",
      tint: "#8A6A2F",
      purpose: "Archived email",
    });
  }
  return base44.asServiceRole.entities.MailMessage.update(id, {
    ...(moved?.external_id ? { external_id: moved.external_id } : {}),
    folder: "Archive",
    needs_reply: false,
  });
}

export const bulkInboxAction = async ({ data, context }) => {
    if (data.action === "move" && !data.folder) {
      throw new Error("Choose a destination folder before moving messages.");
    }
    const base44 = visitorClient(context.getBase44());
    const completed = [];
    const failures = [];
    for (const id of new Set(data.ids)) {
      try {
        if (data.action === "read" || data.action === "unread") {
          await updateReadState(base44, id, data.action === "read");
        } else if (data.action === "archive") {
          await archiveMessageRecord(base44, id);
        } else if (data.action === "delete") {
          await deleteMessageRecord(base44, id);
        } else {
          await fileMessageRecord(base44, id, data.folder);
        }
        completed.push(id);
      } catch (error) {
        failures.push({
          id,
          error: error?.message || "The action failed for this message.",
        });
      }
    }
    return { completed, failures };
  };

// Trash is a short memory: the last handful of deleted messages, newest first.
const TRASH_LIMIT = 15;

export const getTrash = async ({ context }) => {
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
  };

// Puts a deleted message back: the mailbox restores its own copy, and the app
// recreates the record it dropped, so the message lands in the inbox again.
export const restoreTrashedMessage = async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const record = await base44.asServiceRole.entities.MailTrash.get(data.id);
    const entry = await getSourceEntry(base44, record.source || "outlook");
    if (!entry) throw new Error("That mailbox isn’t connected any more.");

    return restoreMailboxMessage({
      record,
      restoreAtProvider: (trashRecord) => restoreFromProvider(entry, trashRecord),
      restoreInApp: async (trashRecord, movedId) => {
        const externalId = movedId || trashRecord.external_id;
        const existingPage = await base44.asServiceRole.entities.MailMessage.filter(
          { source: trashRecord.source, external_id: externalId },
          { limit: 1 }
        );
        const existing = Array.isArray(existingPage) ? existingPage[0] : existingPage?.items?.[0];
        if (existing) return existing;
        return base44.asServiceRole.entities.MailMessage.create({
          external_id: externalId,
          source: trashRecord.source,
          account_email: trashRecord.account_email,
          message_id: trashRecord.message_id,
          subject: trashRecord.subject,
          from_name: trashRecord.from_name,
          from_email: trashRecord.from_email,
          preview: trashRecord.preview,
          summary: trashRecord.summary,
          reason: trashRecord.reason,
          received_at: trashRecord.received_at || undefined,
          web_link: trashRecord.web_link,
          is_read: true,
          importance: trashRecord.importance || "normal",
          needs_reply: Boolean(trashRecord.needs_reply),
          folder: "Inbox",
          classified: true,
        });
      },
      removeTrashRecord: (trashId) =>
        base44.asServiceRole.entities.MailTrash.delete(trashId),
    });
  };

export const getMailDrafts = async ({ context }) => {
    const base44 = visitorClient(context.getBase44());
    const { focused } = await getFocus(base44);
    const page = await base44.asServiceRole.entities.MailDraft.filter(
      { source: focused },
      { sort: "-saved_at", limit: 100 }
    );
    const items = page.items ?? [];
    const replyIds = [...new Set(items.map((draft) => draft.reply_to_id).filter(Boolean))];
    const replyPage = replyIds.length
      ? await base44.asServiceRole.entities.MailMessage.filter(
          { id: { $in: replyIds } },
          { limit: replyIds.length }
        )
      : { items: [] };
    const replies = new Map((replyPage.items ?? []).map((mail) => [mail.id, mail]));
    return {
      mailbox: focused,
      items: items.map((draft) => ({
        ...draft,
        replyMail: draft.reply_to_id ? replies.get(draft.reply_to_id) || null : null,
      })),
    };
  };

export const saveMailDraft = async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const entry = await getSourceEntry(base44, data.source);
    if (!entry) throw new Error("That mailbox is no longer connected.");
    let replyRecord = null;
    if (data.draft_type === "reply") {
      if (!data.reply_to_id) throw new Error("Choose a message to reply to.");
      replyRecord = await base44.asServiceRole.entities.MailMessage.get(data.reply_to_id);
      if (replyRecord.source !== data.source) {
        throw new Error("The reply draft belongs to a different mailbox.");
      }
    } else if (data.reply_to_id) {
      throw new Error("A new-message draft cannot include a reply target.");
    }

    let previous = null;
    if (data.id) {
      previous = await base44.asServiceRole.entities.MailDraft.get(data.id);
      if (previous.source !== data.source || previous.draft_type !== data.draft_type) {
        throw new Error("This draft no longer matches the selected mailbox.");
      }
    }

    // Only a file this visitor uploaded may travel with the draft.
    const attachments = await assertOwnedAttachments(base44, data.attachments);
    const providerDraft = await saveProviderDraft(
      base44,
      entry,
      replyRecord,
      { ...data, attachments },
      previous || {}
    );
    const values = {
      source: data.source,
      draft_type: data.draft_type,
      reply_to_id: data.reply_to_id || "",
      to: data.to || "",
      cc: data.cc || "",
      bcc: data.bcc || "",
      subject: data.subject || "",
      body: data.body || "",
      attachments,
      saved_at: new Date().toISOString(),
      ...providerDraft,
    };
    let saved;
    try {
      saved = previous
        ? await base44.asServiceRole.entities.MailDraft.update(previous.id, values)
        : await base44.asServiceRole.entities.MailDraft.create(values);
    } catch (error) {
      if (previous) {
        throw new Error(
          `${error?.message || "Triage could not update the saved draft."} The provider draft was saved, but its Triage record could not be updated.`
        );
      }
      try {
        await deleteProviderDraft(entry, providerDraft);
      } catch (cleanupError) {
        throw new Error(
          `${error?.message || "Triage could not save the draft record."} The provider draft also could not be removed: ${cleanupError?.message || "cleanup failed."}`
        );
      }
      throw error;
    }
    return { ...saved, provider: entry.label };
  };

export const deleteMailDraft = async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const drafts = base44.asServiceRole.entities.MailDraft;
    const draft = await drafts.get(data.id);
    const entry = await getSourceEntry(base44, draft.source);
    if (!entry) throw new Error("That mailbox is no longer connected.");
    await deleteProviderDraft(entry, draft);
    return drafts.delete(data.id);
  };

async function removeSentDraft(base44, entry, id, type, source, replyToId = "") {
  if (!id) return "";
  const drafts = base44.asServiceRole.entities.MailDraft;
  let draft;
  try {
    draft = await drafts.get(id);
    if (
      draft.source !== source ||
      draft.draft_type !== type ||
      (type === "reply" && draft.reply_to_id !== replyToId)
    ) {
      throw new Error("The saved draft no longer matches the sent message.");
    }
  } catch (error) {
    return error?.message || "The sent message’s saved draft could not be loaded.";
  }
  let cleanupError = "";
  try {
    await deleteProviderDraft(entry, draft);
  } catch (error) {
    cleanupError = error?.message || "The provider draft could not be removed.";
  }
  try {
    await drafts.delete(id);
  } catch (error) {
    const recordError = error?.message || "The saved draft could not be removed from Triage.";
    return cleanupError ? `${cleanupError} ${recordError}` : recordError;
  }
  return cleanupError;
}

export const getMessageDetail = async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const record = await base44.asServiceRole.entities.MailMessage.get(data.id);
    const entry = await getSourceEntry(base44, record.source || "outlook");
    if (!entry) throw new Error("That mailbox isn’t connected any more.");
    return fetchMessageDetail(entry, record);
  };

export const sendReply = async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const record = await base44.asServiceRole.entities.MailMessage.get(data.id);
    const entry = await getSourceEntry(base44, record.source || "outlook");
    if (!entry) throw new Error("That mailbox isn’t connected any more.");
    const attachments = await assertOwnedAttachments(base44, data.attachments);
    await consumeUsage(context.getBase44(), context.visitorId, "mail_send");
    const result = await deliverReply(base44, entry, record, { ...data, attachments });
    const draft_cleanup_error = await removeSentDraft(
      base44,
      entry,
      data.draft_id,
      "reply",
      entry.source,
      record.id
    );
    return { ...result, draft_cleanup_error };
  };

export const sendNewMessage = async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const entry = (await getSources(base44)).find((source) => source.source === data.source);
    if (!entry) throw new Error("Connect a mailbox before sending an email.");
    const { source, draft_id, ...message } = data;
    const attachments = await assertOwnedAttachments(base44, message.attachments);
    await consumeUsage(context.getBase44(), context.visitorId, "mail_send");
    const result = await deliverNewMessage(base44, entry, { ...message, attachments });
    const draft_cleanup_error = await removeSentDraft(
      base44,
      entry,
      draft_id,
      "compose",
      source
    );
    return { ...result, draft_cleanup_error };
  };

export const markHandled = async ({ data, context }) =>
    visitorClient(context.getBase44()).entities.MailMessage.update(data.id, { needs_reply: false });

export const setReadState = async ({ data, context }) =>
    updateReadState(
      visitorClient(context.getBase44()),
      data.id,
      data.is_read
    );

// Leaving Worth tracking only stops the watching — the message keeps its folder
// and its handled state.
export const dismissTracking = async ({ data, context }) =>
    visitorClient(context.getBase44()).entities.MailMessage.update(data.id, { tracking_dismissed: true });

export const getFolderInbox = async ({ data, context }) => {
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
  };

// Where a session should open: a new account has no setup record yet, so it
// starts on Setup Triage; a returning account starts on Today. A setup whose
// mailbox has since been disconnected goes back to Setup as well.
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

export const getInboxView = async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const { focused, sources, setup } = await getFocus(base44);
    const selectedSource = data?.source || focused;
    const mailbox = sources.find((entry) => entry.source === selectedSource);
    if (data?.source && !mailbox) throw new Error("That mailbox is no longer connected.");
    const needle = (data?.query || "").trim();
    const pageSize = PAGE_SIZES.includes(data?.pageSize) ? data.pageSize : PAGE_SIZES[0];
    const segment = data?.segment || "all";
    const quickFilter = data?.quickFilter || "all";
    // Checking the Sent folder for answers is the slowest part of this view, so
    // it runs every few minutes instead of on every page and segment change.
    const REPLY_CHECK_MS = 5 * 60 * 1000;
    const lastCheck = setup?.replies_checked_at ? Date.parse(setup.replies_checked_at) : 0;
    const checkDue =
      !setup?.id || !Number.isFinite(lastCheck) || Date.now() - lastCheck > REPLY_CHECK_MS;
    if (!mailbox?.error && !needle && checkDue) {
      await clearAnsweredReplies(base44, selectedSource, sources);
      if (setup?.id) {
        await base44.asServiceRole.entities.TriageSetup.update(setup.id, {
          replies_checked_at: new Date().toISOString(),
        });
      }
    }

    // Only mail still sitting in the inbox needs a decision. Anything already
    // filed is handled, so it stays in its folder instead of this list.
    const base = [{ source: selectedSource }, { folder: "Inbox" }];
    if (quickFilter === "unread") base.push({ is_read: false });
    if (quickFilter === "past_week" || quickFilter === "past_month") {
      const days = quickFilter === "past_week" ? 7 : 30;
      base.push({
        received_at: { $gte: new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString() },
      });
    }
    if (needle) {
      if (mailbox?.error) throw new Error(mailbox.error);
      const contentMatches = mailbox
        ? await searchInboxContent(base44, mailbox, needle)
        : [];
      const literalNeedle = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const textMatches = [
        { subject: { $regex: literalNeedle, $options: "i" } },
        { from_name: { $regex: literalNeedle, $options: "i" } },
        { from_email: { $regex: literalNeedle, $options: "i" } },
        { preview: { $regex: literalNeedle, $options: "i" } },
        { summary: { $regex: literalNeedle, $options: "i" } },
      ];
      if (contentMatches.length) {
        textMatches.push({ external_id: { $in: contentMatches } });
      }
      base.push({
        $or: textMatches,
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
      if (record && record.source === selectedSource) {
        if ((record.folder || "Inbox") === "Inbox") {
          const newer = await base44.asServiceRole.entities.MailMessage.count({
            source: selectedSource,
            folder: "Inbox",
            received_at: { $gt: record.received_at },
          });
          focusPage = Math.floor(newer / pageSize) + 1;
        } else {
          pinned = { ...record, bucket: "pinned" };
        }
      }
    }

    // Paging and typing in search leave the totals alone, so the caller can ask
    // for the rows only and keep the numbers already on screen. That saves four
    // reads per request on the busiest path and keeps one session under the
    // entity read allowance.
    const skipCounts = Boolean(data?.skipCounts);
    const [counts, filed] = skipCounts
      ? [null, null]
      : await Promise.all([
          Promise.all(
            Object.values(BUCKETS).map((clause) =>
              base44.asServiceRole.entities.MailMessage.count({ $and: [...base, clause] })
            )
          ),
          base44.asServiceRole.entities.MailMessage.count({
            source: selectedSource,
            folder: { $ne: "Inbox" },
          }),
        ]);

    const byBucket = counts
      ? { reply: counts[0], important: counts[1], unsorted: counts[2] }
      : null;
    const total = byBucket
      ? segment === "all"
        ? counts[0] + counts[1] + counts[2]
        : byBucket[segment]
      : null;
    const pageCount = total === null ? null : Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(
      Math.max(data?.page || focusPage, 1),
      pageCount ?? Number.MAX_SAFE_INTEGER
    );

    const where =
      segment === "all" ? { $and: base } : { $and: [...base, BUCKETS[segment]] };
    const rows = await base44.asServiceRole.entities.MailMessage.filter(
      where,
      "-received_at",
      pageSize,
      (page - 1) * pageSize
    );

    const folders = skipCounts
      ? null
      : (await loadFolders(base44))
          .filter((folder) => (folder.source || "outlook") === selectedSource)
          .map((folder) => ({ name: folder.name, tint: folder.tint || "#8A8A85" }));

    return {
      items: rows.map((mail) => ({ ...mail, bucket: bucketFor(mail) })),
      pinned,
      page,
      pageSize,
      pageCount,
      total,
      filed,
      counts: byBucket,
      mailbox: {
        source: selectedSource,
        label: mailbox?.label || "Mailbox",
        error: mailbox?.error || "",
      },
      sync: {
        lastSyncAt: setup?.last_sync_at || "",
        error: setup?.last_sync_error || "",
      },
      folders,
    };
  };