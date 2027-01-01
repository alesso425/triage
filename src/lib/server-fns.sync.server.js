import { getRequest } from "@tanstack/react-start/server";
import {
  backfillState as readBackfillState,
  runBackfill as runBackfillBatch,
} from "@/lib/backfill.server";
import {
  applyAutomation,
  getFocus,
  loadFolders,
  loadSetup,
  providerCache,
  refreshSourceFolders,
  runSync,
  syncMailbox,
  withImapEntry,
} from "@/lib/mail-core.server";
import { consumeUsage } from "@/lib/rate-limit.server";
import { visitorClient } from "@/lib/visitor.server";

// Opening Today syncs, so moving between pages could start several full syncs a
// minute. Those writes are what a visitor's request allowance ran out on, so a
// page-load sync is skipped when the same mailbox synced moments ago. Pressing
// Sync now still syncs immediately.
const AUTOMATIC_SYNC_COOLDOWN_MS = 60 * 1000;

export const syncInbox = async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    if (data?.automatic) {
      const setup = await loadSetup(base44);
      const lastSync = setup?.last_sync_at ? Date.parse(setup.last_sync_at) : NaN;
      if (Number.isFinite(lastSync) && Date.now() - lastSync < AUTOMATIC_SYNC_COOLDOWN_MS) {
        return {
          connected: true,
          skipped: "recently_synced",
          last_sync_at: setup.last_sync_at,
          imported: 0,
          classified: 0,
          filed: 0,
          sources: [],
          errors: [],
        };
      }
    }
    // A sync reads the mailbox and can run AI classification, so it counts
    // against the visitor's budget before any of that work starts.
    await consumeUsage(context.getBase44(), context.visitorId, "mail_sync");
    const requestUrl = new URL(getRequest().url);
    return runSync(
      base44,
      `https://${requestUrl.host}`,
      undefined,
      requestUrl.origin
    );
  };

export const rerunAutomation = async ({ context }) => {
    await consumeUsage(context.getBase44(), context.visitorId, "mail_sync");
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
  };

export const getBackfillState = async ({ context }) => readBackfillState(visitorClient(context.getBase44()));

export const runBackfill = async ({ context }) => {
    await consumeUsage(context.getBase44(), context.visitorId, "mail_sync");
    return runBackfillBatch(visitorClient(context.getBase44()));
  };