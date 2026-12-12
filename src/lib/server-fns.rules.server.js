import {
  createGmailFilter,
  deleteGmailFilter,
} from "@/lib/gmail.server";
import {
  createOutlookRules,
  deleteOutlookRules,
  updateOutlookRulesEnabled,
} from "@/lib/outlook.server";
import {
  disconnectMailProvider,
  ensureProviderFolder,
  folderCounts,
  getFocus,
  getSourceEntry,
  getSources,
  loadFolders,
  providerFolders,
  tintFor,
} from "@/lib/mail-core.server";
import { removeOutlookSubscription } from "@/lib/outlook-subscriptions.server";
import { ruleMatchesSource, rulesForSource } from "@/lib/mailbox-rules";
import { getRuleSuggestions } from "@/lib/rule-suggestions.server";
import { visitorClient } from "@/lib/visitor.server";

function ruleProviderError(provider, error) {
  if (/\b403\b|insufficient.*scope|Authorization_RequestDenied/i.test(error?.message || "")) {
    const label = provider === "gmail" ? "Gmail" : "Outlook";
    return new Error(`Reconnect ${label} to grant permission to manage native mail rules.`);
  }
  return error;
}

async function createNativeRules(entry, matchValue, folder) {
  if (entry.provider === "gmail") {
    return createGmailFilter(entry.connection.accessToken, matchValue, folder.external_id);
  }
  if (entry.provider === "outlook") {
    return createOutlookRules(
      entry.connection.accessToken,
      matchValue,
      folder.external_id,
      folder.name
    );
  }
  throw new Error("This IMAP server does not expose a standard native-rules API.");
}

async function deleteNativeRules(entry, ruleIds) {
  if (!ruleIds.length) return;
  if (entry.provider === "gmail") {
    for (const id of ruleIds) await deleteGmailFilter(entry.connection.accessToken, id);
    return;
  }
  if (entry.provider === "outlook") {
    await deleteOutlookRules(entry.connection.accessToken, ruleIds);
    return;
  }
  throw new Error("This IMAP server does not expose a standard native-rules API.");
}

async function createRuleAndPersist(
  base44,
  entry,
  matchValue,
  folder,
  { enabled = true, matchedCount = 0 } = {}
) {
  const nativeRuleIds = enabled
    ? await createNativeRules(entry, matchValue, folder).catch((error) => {
        throw ruleProviderError(entry.provider, error);
      })
    : [];
  try {
    return await base44.asServiceRole.entities.FolderRule.create({
      match_value: matchValue,
      target_folder: folder.name,
      source: entry.source,
      native_rule_ids: nativeRuleIds,
      native_managed: true,
      enabled,
      matched_count: matchedCount,
    });
  } catch (error) {
    try {
      await deleteNativeRules(entry, nativeRuleIds);
    } catch (cleanupError) {
      throw new Error(
        `Couldn’t save the Triage rule. Provider cleanup also failed: ${cleanupError.message}`
      );
    }
    throw error;
  }
}

async function installNativeRuleRecord(base44, entry, rule, folder) {
  const nativeRuleIds = rule.enabled
    ? await createNativeRules(entry, rule.match_value, folder).catch((error) => {
        throw ruleProviderError(entry.provider, error);
      })
    : [];
  try {
    return await base44.asServiceRole.entities.FolderRule.update(rule.id, {
      native_rule_ids: nativeRuleIds,
      native_managed: true,
    });
  } catch (error) {
    try {
      await deleteNativeRules(entry, nativeRuleIds);
    } catch (cleanupError) {
      throw new Error(
        `Couldn’t update the Triage rule. Provider cleanup also failed: ${cleanupError.message}`
      );
    }
    throw error;
  }
}

// Disconnect also removes provider-native rules before clearing the mailbox records.
export const disconnectMailbox = async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const entry = await getSourceEntry(base44, data.source);
    if (entry) {
      if (entry.provider === "outlook") {
        await removeOutlookSubscription(base44, entry);
      }
      const rulePage = await base44.asServiceRole.entities.FolderRule.filter(
        { source: data.source },
        { limit: 500 }
      );
      const rules = rulePage?.items || [];
      for (const rule of rules) {
        await deleteNativeRules(
          entry,
          Array.isArray(rule.native_rule_ids) ? rule.native_rule_ids : []
        );
      }
    }
    return disconnectMailProvider(base44, data.source);
  };


export const getFolders = async ({ context }) => {
    const base44 = visitorClient(context.getBase44());
    const { focused, sources } = await getFocus(base44);
    const focusedMailbox = sources.find((entry) => entry.source === focused);
    const [allFolders, rulePage] = await Promise.all([
      loadFolders(base44),
      base44.asServiceRole.entities.FolderRule.list("-created_date", 100),
    ]);
    const rawRules = Array.isArray(rulePage) ? rulePage : rulePage?.items ?? [];
    const accounts = sources.map((entry) => ({
      source: entry.source,
      label: entry.label || "Mailbox",
      email: entry.account?.email || "",
      primary: entry.source === focused,
    }));
    const folderGroups = await Promise.all(
      sources.map(async (entry) => {
        const sourceFolders = allFolders.filter(
          (folder) => (folder.source || "outlook") === entry.source
        );
        const names = new Set(sourceFolders.map((folder) => folder.name));
        const sourceRules = rulesForSource(rawRules, entry.source).filter((rule) =>
          names.has(rule.target_folder)
        );
        const [counts, providerList] = await Promise.all([
          folderCounts(base44, entry.source),
          entry.provider === "imap" ? Promise.resolve([]) : providerFolders(entry),
        ]);
        const providerCounts = new Map(
          providerList.map((folder) => [
            String(folder.name || folder.displayName || "").toLowerCase(),
            folder.count,
          ])
        );
        return sourceFolders.map((folder) => ({
          id: folder.id,
          name: folder.name,
          source: entry.source,
          label: entry.label || "Mailbox",
          tint: folder.tint || "#8A8A85",
          system: folder.name.toLowerCase() === "archive",
          count:
            providerCounts.get(folder.name.toLowerCase()) ?? counts.get(folder.name) ?? 0,
          rules: sourceRules
            .filter((rule) => rule.target_folder === folder.name)
            .map((rule) => ({ id: rule.id, match_value: rule.match_value })),
        }));
      })
    );
    const folders = folderGroups.flat();
    const focusedFolders = folders.filter((folder) => folder.source === focused);
    const focusedNames = new Set(focusedFolders.map((folder) => folder.name));
    const rules = rulesForSource(rawRules, focused).filter((rule) =>
      focusedNames.has(rule.target_folder)
    );

    return {
      mailbox: {
        source: focused,
        label: focusedMailbox?.label || "Mailbox",
        email: focusedMailbox?.account?.email || "",
      },
      accounts,
      folders,
      focusedFolders,
      rules,
    };
  };

export const saveRule = async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const { focused, sources } = await getFocus(base44);
    const folders = await loadFolders(base44);
    const target = folders.find(
      (folder) =>
        (folder.source || "outlook") === focused &&
        folder.name.toLowerCase() === data.target_folder.trim().toLowerCase()
    );
    if (!target) throw new Error("Choose a folder in the selected mailbox.");
    if (!target.external_id) throw new Error("This folder is not linked to the provider.");
    const entry = sources.find((source) => source.source === focused);
    if (!entry) throw new Error("That mailbox isn’t connected.");
    return createRuleAndPersist(base44, entry, data.match_value.trim(), target);
  };

export const dismissRuleSuggestion = async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const { focused, setup } = await getFocus(base44);
    if (!setup?.setup_complete) throw new Error("Complete setup before dismissing a rule suggestion.");
    const folders = (await loadFolders(base44)).filter(
      (folder) => (folder.source || "outlook") === focused
    );
    const suggestions = await getRuleSuggestions(base44, focused, setup, folders);
    if (!suggestions.some((suggestion) => suggestion.id === data.id)) {
      throw new Error("That suggestion is no longer available.");
    }
    const dismissed = Array.isArray(setup.dismissed_rule_suggestions)
      ? setup.dismissed_rule_suggestions
      : [];
    if (!dismissed.includes(data.id)) {
      await base44.asServiceRole.entities.TriageSetup.update(setup.id, {
        dismissed_rule_suggestions: [...dismissed.slice(-99), data.id],
      });
    }
    return { dismissed: true };
  };

export const acceptRuleSuggestion = async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const { focused, sources, setup } = await getFocus(base44);
    if (!setup?.setup_complete) throw new Error("Complete setup before accepting a rule suggestion.");
    const entry = sources.find((source) => source.source === focused);
    if (!entry) throw new Error("That mailbox isn’t connected.");
    if (entry.provider === "imap") {
      throw new Error("This IMAP server does not expose a standard native-rules API.");
    }

    const folders = (await loadFolders(base44)).filter(
      (folder) => (folder.source || "outlook") === focused
    );
    const suggestions = await getRuleSuggestions(base44, focused, setup, folders);
    const suggestion = suggestions.find((item) => item.id === data.id);
    if (!suggestion) throw new Error("That suggestion is no longer available.");

    let folder = folders.find(
      (item) => item.name.toLowerCase() === suggestion.suggestedFolder.toLowerCase()
    );
    let addedMapping = false;
    if (!folder) {
      const cache = await providerFolders(entry);
      const existing = cache.find(
        (item) =>
          String(item.name || item.displayName || "").toLowerCase() ===
          suggestion.suggestedFolder.toLowerCase()
      );
      const externalId =
        existing?.id || (await ensureProviderFolder(entry, suggestion.suggestedFolder, cache));
      if (!externalId) {
        throw new Error(`Couldn’t create “${suggestion.suggestedFolder}” in ${entry.label}.`);
      }
      folder = {
        name: existing?.name || existing?.displayName || suggestion.suggestedFolder,
        source: focused,
        external_id: externalId,
        tint: tintFor(suggestion.suggestedFolder),
        purpose: "",
      };
      folder = await base44.asServiceRole.entities.MailFolder.create(folder);
      addedMapping = true;
    }

    try {
      return await createRuleAndPersist(base44, entry, suggestion.matchValue, folder);
    } catch (error) {
      if (addedMapping) {
        try {
          await base44.asServiceRole.entities.MailFolder.delete(folder.id);
        } catch (cleanupError) {
          throw new Error(
            `Couldn’t create the native rule. The new folder mapping also couldn’t be removed: ${cleanupError.message}`
          );
        }
      }
      throw error;
    }
  };

export const installNativeRule = async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const { focused, sources } = await getFocus(base44);
    const rule = await base44.asServiceRole.entities.FolderRule.get(data.id);
    if (!ruleMatchesSource(rule, focused)) throw new Error("That rule belongs to another mailbox.");
    if (rule.native_managed) return rule;

    const entry = sources.find((item) => item.source === focused);
    if (!entry) throw new Error("That mailbox isn’t connected.");
    if (entry.provider === "imap") {
      throw new Error("This IMAP server does not expose a standard native-rules API.");
    }

    const folders = await loadFolders(base44);
    const folder = folders.find(
      (item) => (item.source || "outlook") === focused && item.name === rule.target_folder
    );
    if (!folder?.external_id) throw new Error("The rule’s destination folder is no longer available.");

    if (rule.source === focused) {
      return installNativeRuleRecord(base44, entry, rule, folder);
    }

    const sourceRulePage = await base44.asServiceRole.entities.FolderRule.filter(
      { source: focused },
      { limit: 200 }
    );
    const duplicate = (sourceRulePage?.items || []).find(
      (item) =>
        item.target_folder.toLowerCase() === rule.target_folder.toLowerCase() &&
        item.match_value.toLowerCase().trim() === rule.match_value.toLowerCase().trim()
    );
    if (duplicate) {
      return duplicate.native_managed
        ? duplicate
        : installNativeRuleRecord(base44, entry, duplicate, folder);
    }
    return createRuleAndPersist(base44, entry, rule.match_value, folder, {
      enabled: rule.enabled,
      matchedCount: rule.matched_count || 0,
    });
  };

export const toggleRule = async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const { focused, sources } = await getFocus(base44);
    const rule = await base44.asServiceRole.entities.FolderRule.get(data.id);
    if (!ruleMatchesSource(rule, focused)) throw new Error("That rule belongs to another mailbox.");
    const source = rule.source || focused;
    const entry = sources.find((item) => item.source === source);
    if (!entry) throw new Error("That mailbox isn’t connected.");
    const ruleIds = Array.isArray(rule.native_rule_ids) ? rule.native_rule_ids : [];
    if (!rule.source && !ruleIds.length) {
      return base44.asServiceRole.entities.FolderRule.update(data.id, { enabled: data.enabled });
    }
    if (entry.provider === "imap") {
      if (data.enabled) {
        throw new Error("This IMAP server does not expose a standard native-rules API.");
      }
      return base44.asServiceRole.entities.FolderRule.update(data.id, { enabled: false });
    }

    if (!data.enabled) {
      if (entry.provider === "gmail") {
        if (!ruleIds.length) {
          return base44.asServiceRole.entities.FolderRule.update(data.id, {
            enabled: false,
            native_rule_ids: [],
          });
        }
        await deleteNativeRules(entry, ruleIds);
        try {
          return await base44.asServiceRole.entities.FolderRule.update(data.id, {
            enabled: false,
            native_rule_ids: [],
          });
        } catch (error) {
          try {
            const folders = await loadFolders(base44);
            const folder = folders.find(
              (item) => (item.source || "outlook") === source && item.name === rule.target_folder
            );
            if (!folder?.external_id) throw new Error("The rule’s destination folder is unavailable.");
            const restoredIds = await createNativeRules(entry, rule.match_value, folder);
            await base44.asServiceRole.entities.FolderRule.update(data.id, {
              enabled: true,
              native_rule_ids: restoredIds,
              native_managed: true,
            });
          } catch (rollbackError) {
            throw new Error(
              `Couldn’t disable the Triage rule. Gmail rule restoration also failed: ${rollbackError.message}`
            );
          }
          throw error;
        }
      }
      await updateOutlookRulesEnabled(entry.connection.accessToken, ruleIds, false);
      try {
        return await base44.asServiceRole.entities.FolderRule.update(data.id, {
          enabled: false,
          native_managed: true,
        });
      } catch (error) {
        try {
          await updateOutlookRulesEnabled(entry.connection.accessToken, ruleIds, true);
        } catch (rollbackError) {
          throw new Error(
            `Couldn’t disable the Triage rule. Outlook rule restoration also failed: ${rollbackError.message}`
          );
        }
        throw error;
      }
    }

    if (entry.provider === "outlook" && ruleIds.length) {
      await updateOutlookRulesEnabled(entry.connection.accessToken, ruleIds, true);
      try {
        return await base44.asServiceRole.entities.FolderRule.update(data.id, {
          enabled: true,
          source,
          native_managed: true,
        });
      } catch (error) {
        try {
          await updateOutlookRulesEnabled(entry.connection.accessToken, ruleIds, false);
        } catch (rollbackError) {
          throw new Error(
            `Couldn’t enable the Triage rule. Outlook rule rollback also failed: ${rollbackError.message}`
          );
        }
        throw error;
      }
    }

    const folders = await loadFolders(base44);
    const folder = folders.find(
      (item) => (item.source || "outlook") === source && item.name === rule.target_folder
    );
    if (!folder?.external_id) throw new Error("The rule’s destination folder is no longer available.");
    const nativeRuleIds = await createNativeRules(entry, rule.match_value, folder).catch((error) => {
      throw ruleProviderError(entry.provider, error);
    });
    try {
      return await base44.asServiceRole.entities.FolderRule.update(data.id, {
        enabled: true,
        source,
        native_rule_ids: nativeRuleIds,
        native_managed: true,
      });
    } catch (error) {
      try {
        await deleteNativeRules(entry, nativeRuleIds);
      } catch (cleanupError) {
        throw new Error(
          `Couldn’t update the Triage rule. Provider cleanup also failed: ${cleanupError.message}`
        );
      }
      throw error;
    }
  };

export const deleteRule = async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const { focused } = await getFocus(base44);
    const rule = await base44.asServiceRole.entities.FolderRule.get(data.id);
    if (!ruleMatchesSource(rule, focused)) throw new Error("That rule belongs to another mailbox.");
    const source = rule.source || focused;
    const entry = await getSourceEntry(base44, source);
    if (entry) {
      await deleteNativeRules(
        entry,
        Array.isArray(rule.native_rule_ids) ? rule.native_rule_ids : []
      );
    }
    return base44.asServiceRole.entities.FolderRule.delete(data.id);
  };

