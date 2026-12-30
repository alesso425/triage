import {
  fetchGmailLabels,
  fetchGmailOlderPage,
  gmailInboxTotal,
  toGmailMessageRecord,
} from "@/lib/gmail.server";
import {
  fetchInboxOlderPage,
  fetchMailFolders,
  outlookInboxTotal,
  toMessageRecord,
} from "@/lib/outlook.server";
import { imapInboxPageOn, imapInboxTotalOn, toImapMessageRecord } from "@/lib/imap.server";
import {
  finishSync,
  getFocus,
  loadFolders,
  providerCache,
  withImapEntry,
} from "@/lib/mail-core.server";
import {
  encodeBackfillCursor,
  epochSeconds,
  oldestStamp,
  pageHasMore,
  parseBackfillCursor,
} from "@/lib/backfill-cursor";

// How many older messages one pass reads. Small enough that a single click
// finishes comfortably, large enough to make visible progress.
const BATCH = 40;

function pageItems(page) {
  return page?.items ?? (Array.isArray(page) ? page : []);
}

export async function loadBackfill(base44, source) {
  const list = pageItems(await base44.asServiceRole.entities.MailBackfill.filter({ source }, { limit: 1 }));
  return list[0] || null;
}

function summary(entry, record) {
  const total = Number(record?.total || 0);
  const processed = Number(record?.processed || 0);
  const complete = Boolean(record?.complete);
  const percent = complete
    ? 100
    : total
      ? Math.min(99, Math.round((processed / total) * 100))
      : 0;

  return {
    source: entry?.source || "",
    label: entry?.label || "Mailbox",
    connected: Boolean(entry),
    total,
    processed,
    percent,
    complete,
    started: Boolean(record),
  };
}

export async function backfillState(base44) {
  const { focused, sources } = await getFocus(base44);
  const entry = sources.find((item) => item.source === focused) || null;
  const record = entry ? await loadBackfill(base44, focused) : null;
  return summary(entry, record);
}

async function inboxTotal(entry) {
  if (entry.provider === "imap") return imapInboxTotalOn(entry.client).catch(() => 0);
  const token = entry.connection.accessToken;
  return entry.provider === "gmail"
    ? gmailInboxTotal(token).catch(() => 0)
    : outlookInboxTotal(token).catch(() => 0);
}

// One page of mail older than the cursor, newest first, plus the cursor the
// next pass continues from and whether the provider has anything older left.
async function olderPage(entry, cursor, batch) {
  if (entry.provider === "imap") {
    const messages = await imapInboxPageOn(entry.client, batch, Number(cursor) || 0);
    const records = messages.map((message) => toImapMessageRecord(message, entry));
    const uids = messages.map((message) => Number(message.uid)).filter(Number.isFinite);
    return {
      records,
      cursor: uids.length ? String(Math.min(...uids)) : cursor,
      hasMore: pageHasMore({ count: messages.length, batch }),
    };
  }

  if (entry.provider === "gmail") {
    const token = entry.connection.accessToken;
    const state = parseBackfillCursor(cursor);
    const before = Number(state.before) || 0;
    const labels = await fetchGmailLabels(token).catch(() => []);
    const labelNames = new Map(labels.map((label) => [label.id, label.name]));
    let page;
    try {
      page = await fetchGmailOlderPage(token, { max: batch, before, pageToken: state.token });
    } catch (error) {
      // Gmail forgets a page marker after a while; the timestamp resumes the walk.
      if (!state.token) throw error;
      page = await fetchGmailOlderPage(token, { max: batch, before });
    }
    const records = page.messages.map((message) =>
      toGmailMessageRecord(message, entry.account?.email || "", labelNames)
    );
    return {
      records,
      cursor: encodeBackfillCursor({
        token: page.nextPageToken,
        before: epochSeconds(oldestStamp(records)) || state.before,
      }),
      hasMore: pageHasMore({
        count: page.messages.length,
        batch,
        marker: page.nextPageToken,
      }),
    };
  }

  const token = entry.connection.accessToken;
  const state = parseBackfillCursor(cursor);
  const folders = await fetchMailFolders(token).catch(() => []);
  const folderNames = new Map(folders.map((folder) => [folder.id, folder.displayName]));
  let page;
  try {
    page = await fetchInboxOlderPage(token, {
      top: batch,
      before: state.before,
      nextLink: state.next,
    });
  } catch (error) {
    // An expired page marker falls back to the timestamp the walk had reached.
    if (!state.next) throw error;
    page = await fetchInboxOlderPage(token, { top: batch, before: state.before });
  }
  const records = page.messages.map((message) =>
    toMessageRecord(message, folderNames, entry.account?.email || "")
  );
  return {
    records,
    cursor: encodeBackfillCursor({
      next: page.nextLink,
      before: oldestStamp(records) || state.before,
    }),
    hasMore: pageHasMore({ count: page.messages.length, batch, marker: page.nextLink }),
  };
}

// Reads the next batch of older mail in the focused mailbox, sorts it with the
// same rules as everything else, and remembers how far back it got.
export async function runBackfill(base44) {
  const { focused, sources } = await getFocus(base44);
  const entry = sources.find((item) => item.source === focused) || null;
  if (!entry) return { ...summary(null, null), error: "Connect a mailbox first." };

  const folders = (await loadFolders(base44)).filter(
    (folder) => (folder.source || "outlook") === focused
  );
  if (!folders.length) return { ...summary(entry, null), needsSetup: true };

  const record = await loadBackfill(base44, focused);
  if (record?.complete) return summary(entry, record);

  const cursor = record?.cursor || "";

  const result = await withImapEntry(entry, async (session) => {
    const total = Number(record?.total || 0) || (await inboxTotal(session));
    const cache = await providerCache(session).catch(() => []);
    const page = await olderPage(session, cursor, BATCH);

    if (!page.records.length) {
      return { total, done: true, scanned: 0, imported: 0, filed: 0 };
    }

    const sync = await finishSync(base44, session, folders, page.records, cache);
    return {
      total,
      cursor: page.cursor || cursor,
      scanned: page.records.length,
      done: !page.hasMore,
      ...sync,
    };
  });

  const next = {
    source: focused,
    cursor: result.cursor || cursor,
    total: result.total || 0,
    processed: Number(record?.processed || 0) + result.scanned,
    complete: Boolean(result.done),
  };

  const saved = record
    ? await base44.asServiceRole.entities.MailBackfill.update(record.id, next)
    : await base44.asServiceRole.entities.MailBackfill.create(next);

  return {
    ...summary(entry, saved),
    scanned: result.scanned,
    imported: result.imported || 0,
    filed: result.filed || 0,
  };
}