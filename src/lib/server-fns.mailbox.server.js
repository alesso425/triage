import { getGmailConnection, renameGmailLabel } from "@/lib/gmail.server";
import { renameImapFolder } from "@/lib/imap.server";
import { getOutlookConnection, renameOutlookFolder } from "@/lib/outlook.server";
import {
  SUGGESTED_FOLDERS,
  connectImapAccount,
  disconnectMailProvider,
  ensureProviderFolder,
  getFocus,
  getSourceEntry,
  getSources,
  hasConnectedMailbox,
  loadFolders,
  loadSetup,
  providerFolders,
  refreshSourceFolders,
  saveFocus,
  sortGmailFirst,
  tintFor,
} from "@/lib/mail-core.server";
import { isConfigured } from "@/lib/oauth-tokens.server";
import { removeOutlookSubscription } from "@/lib/outlook-subscriptions.server";
import { consumeUsage } from "@/lib/rate-limit.server";
import { visitorClient } from "@/lib/visitor.server";
import { saveCalendarProviderPreference } from "@/lib/calendar-preference.server";
import { buildMailboxSetupAccounts } from "@/lib/mailbox-setup-state";

export const setFocusedMailbox = async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const sources = await getSources(base44);
    if (!sources.some((entry) => entry.source === data.source)) {
      throw new Error("That mailbox isn’t connected.");
    }
    await saveFocus(base44, data.source);
    return { focused: data.source };
  };

export const checkMailbox = async ({ data, context }) => {
    const sources = await getSources(visitorClient(context.getBase44()));
    const entry = sources.find((item) => item.source === data.source);
    return { connected: Boolean(entry), email: entry?.account?.email || "" };
  };

export const getOAuthSetup = async () => ({
  gmail: isConfigured("gmail"),
  outlook: isConfigured("outlook"),
});

export const renameFolder = async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    let record = await base44.asServiceRole.entities.MailFolder.get(data.id);
    const nextName = data.name.trim();
    if (!nextName || nextName === record.name) return record;
    if (record.name.toLowerCase() === "archive" || nextName.toLowerCase() === "archive") {
      throw new Error("Archive is a system folder and cannot be renamed.");
    }

    const source = record.source || "outlook";

    // A folder picked before its provider id was recorded is still renamable:
    // the repair pass matches it to the mailbox's own folder by name first.
    if (!record.external_id && !source.startsWith("imap:")) {
      const entry = await getSourceEntry(base44, source);
      if (entry) {
        await refreshSourceFolders(base44, entry);
        record = await base44.asServiceRole.entities.MailFolder.get(data.id);
      }
    }

    if (source.startsWith("imap:")) {
      const entry = await getSourceEntry(base44, source);
      if (!entry) throw new Error("That mailbox isn’t connected.");
      const nextPath = await renameImapFolder(
        entry.config,
        record.external_id || record.name,
        nextName
      );
      if (!nextPath) throw new Error("The mailbox did not confirm the folder rename.");
      await base44.asServiceRole.entities.MailMessage.updateMany(
        { source, folder: record.name },
        { $set: { folder: nextName } }
      );
      await base44.asServiceRole.entities.FolderRule.updateMany(
        { target_folder: record.name, source },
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

    if (!connection) throw new Error("That mailbox isn’t connected.");
    if (!record.external_id) {
      throw new Error("This folder is not linked to a provider folder and cannot be renamed.");
    }
    if (source === "gmail") {
      await renameGmailLabel(connection.accessToken, record.external_id, nextName);
    } else {
      await renameOutlookFolder(connection.accessToken, record.external_id, nextName);
    }

    await base44.asServiceRole.entities.MailMessage.updateMany(
      { source, folder: record.name },
      { $set: { folder: nextName } }
    );

    await base44.asServiceRole.entities.FolderRule.updateMany(
      { target_folder: record.name, source },
      { $set: { target_folder: nextName } }
    );

    return base44.asServiceRole.entities.MailFolder.update(data.id, { name: nextName });
  };

export const getStartTarget = async ({ context }) => {
    const base44 = visitorClient(context.getBase44());
    const setup = await loadSetup(base44);
    if (!setup?.setup_complete) return { complete: false, connected: false };
    // The saved setup already records which mailboxes were linked, so a linked
    // one answers without reading the token and IMAP records as well.
    if (setup.gmail_connected || setup.outlook_connected) {
      return { complete: true, connected: true };
    }
    return { complete: true, connected: await hasConnectedMailbox(base44) };
  };

export const getSetupState = async ({ context }) => {
    const base44 = visitorClient(context.getBase44());
    const sources = await getSources(base44);
    const [folders, setup] = await Promise.all([
      loadFolders(base44),
      loadSetup(base44),
    ]);

    const accounts = await buildMailboxSetupAccounts({
      sources: sortGmailFirst(sources),
      folders,
      suggestedFolders: SUGGESTED_FOLDERS,
      fetchProviderFolders: providerFolders,
    });

    return {
      complete: Boolean(setup?.setup_complete),
      calendarProvider: setup?.calendar_provider || "",
      accounts,
    };
  };

export const saveCalendarProvider = async ({ data, context }) =>
  saveCalendarProviderPreference(visitorClient(context.getBase44()), data.provider);

export const completeSetup = async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    // getFocus already resolves the connected mailboxes, so the provider account
    // lookups behind getSources only run once for this save.
    const { focused, sources } = await getFocus(base44);
    const previousFolders = await loadFolders(base44);
    const previousFolderMap = new Map(
      previousFolders.map((folder) => [
        `${folder.source || "outlook"}:${folder.name.toLowerCase()}`,
        folder,
      ])
    );
    const savedNotificationPreferences = (source, name) => {
      const previous = previousFolderMap.get(`${source}:${name.toLowerCase()}`);
      return previous?.notify_enabled && previous.notify_since
        ? { notify_enabled: true, notify_since: previous.notify_since }
        : {};
    };
    const records = [];

    for (const selection of data.accounts) {
      const entry = sources.find((item) => item.source === selection.source);
      if (!entry) throw new Error("A selected mailbox is no longer connected.");

      const existing = await providerFolders(entry);
      const cache = existing.map((folder) => ({
        ...folder,
        displayName: folder.displayName || folder.name,
      }));
      const byId = new Map(existing.map((item) => [item.id, item.name]));
      const taken = new Set();

      for (const id of selection.existing) {
        const name = byId.get(id);
        if (!name) throw new Error(`${entry.label}'s folders changed. Refresh setup and try again.`);
        if (taken.has(name.toLowerCase())) continue;
        taken.add(name.toLowerCase());
        records.push({
          name,
          source: entry.source,
          external_id: id,
          tint: tintFor(name),
          purpose: "",
          ...savedNotificationPreferences(entry.source, name),
        });
      }

      for (const raw of selection.newFolders) {
        const name = raw.trim();
        if (!name || taken.has(name.toLowerCase())) continue;
        taken.add(name.toLowerCase());
        const existingMatch = existing.find(
          (item) => item.name.toLowerCase() === name.toLowerCase()
        );
        const id = existingMatch?.id || (await ensureProviderFolder(entry, name, cache));
        if (!id) {
          throw new Error(`Couldn’t create “${name}” in ${entry.label}.`);
        }
        records.push({
          name: existingMatch?.name || name,
          source: entry.source,
          external_id: id,
          tint: tintFor(name),
          purpose: "",
          ...savedNotificationPreferences(entry.source, existingMatch?.name || name),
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
      ...(previous?.calendar_provider
        ? { calendar_provider: previous.calendar_provider }
        : {}),
      gmail_connected: Boolean(previous?.gmail_connected),
      outlook_connected: Boolean(previous?.outlook_connected),
      sync_claim_id: previous?.sync_claim_id || "",
      sync_claim_until: previous?.sync_claim_until || "",
      last_sync_at: previous?.last_sync_at || "",
      last_sync_error: previous?.last_sync_error || "",
      morning_time: previous?.morning_time,
      morning_last_run: previous?.morning_last_run,
      bedtime_enabled: Boolean(previous?.bedtime_enabled),
      bedtime_time: previous?.bedtime_time,
      bedtime_last_run: previous?.bedtime_last_run,
      suppress_empty_reminders: Boolean(previous?.suppress_empty_reminders),
      timezone: previous?.timezone,
      dismissed_rule_suggestions: previous?.dismissed_rule_suggestions || [],
    });

    return { folderCount: records.length };
  };

export const connectImapMailbox = async ({ data, context }) => {
  await consumeUsage(context.getBase44(), context.visitorId, "imap_connect");
  return connectImapAccount(visitorClient(context.getBase44()), data);
};

// Disconnecting works for every mailbox type and only touches this visitor's
// own mail, folders, rules and trash.