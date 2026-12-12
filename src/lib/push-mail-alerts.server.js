import { secrets } from "base44:runtime";
import { eligibleMailAlertRecipients, getMailAlertPreference } from "@/lib/mail-notification-policy";
import { rulesForSource } from "@/lib/mailbox-rules";
import { sendWebPush } from "@/lib/web-push.server";

function pageItems(page) {
  return page?.items ?? (Array.isArray(page) ? page : []);
}

function validTime(value) {
  const parsed = Date.parse(value || "");
  return Number.isFinite(parsed) ? parsed : null;
}

function alertContent(message, folderName) {
  return {
    title: `Important email · ${folderName}`,
    body: "Triage filed a message here. Tap to review it.",
    tag: `triage-mail-${message.id}`,
    url: `/inbox?mail=${encodeURIComponent(message.id)}&source=${encodeURIComponent(message.source)}`,
  };
}

export async function dispatchMailPushAlerts(base44, source, subject, now = Date.now()) {
  const [folderPage, rulePage] = await Promise.all([
    base44.asServiceRole.entities.MailFolder.filter({}, { limit: 200 }),
    base44.asServiceRole.entities.FolderRule.filter({}, { limit: 200 }),
  ]);
  const folders = pageItems(folderPage).filter(
    (folder) => (folder.source || "outlook") === source
  );
  const rules = rulesForSource(pageItems(rulePage), source);
  const activeFolders = folders.filter(
    (folder) => folder.notify_enabled && validTime(folder.notify_since) !== null
  );
  const activeRules = rules.filter(
    (rule) =>
      rule.enabled && rule.notify_enabled && validTime(rule.notify_since) !== null
  );
  const oldestPreference = [...activeFolders, ...activeRules]
    .map((preference) => validTime(preference.notify_since))
    .sort((left, right) => left - right)[0];
  if (oldestPreference === undefined) {
    return { processed: 0, sent: 0, expired: 0, failed: 0 };
  }
  const destinationFilters = [];
  const folderNames = [...new Set(activeFolders.map((folder) => folder.name))];
  const ruleIds = [...new Set(activeRules.map((rule) => rule.id))];
  if (folderNames.length) destinationFilters.push({ folder: { $in: folderNames } });
  if (ruleIds.length) destinationFilters.push({ notification_rule_id: { $in: ruleIds } });

  const messagePage = await base44.asServiceRole.entities.MailMessage.filter(
    {
      $and: [
        { source },
        { created_date: { $gte: new Date(oldestPreference).toISOString() } },
        { push_notified_at: { $exists: false } },
        { $or: destinationFilters },
      ],
    },
    { sort: "created_date", limit: 100 }
  );
  const candidates = pageItems(messagePage).map((message) => ({
    message,
    preference: getMailAlertPreference(message, folders, rules),
  }));
  const eligible = candidates.filter((candidate) => candidate.preference);
  if (!eligible.length) return { processed: 0, sent: 0, expired: 0, failed: 0 };

  const subscriptionPage = await base44.asServiceRole.entities.PushSubscription.filter(
    { enabled: true },
    { limit: 500 }
  );
  const subscriptions = pageItems(subscriptionPage);
  const targets = eligible.map((candidate) => ({
    ...candidate,
    recipients: eligibleMailAlertRecipients(candidate.message, subscriptions),
  }));
  const recipientCount = targets.reduce((sum, target) => sum + target.recipients.length, 0);
  const stats = { processed: 0, sent: 0, expired: 0, failed: 0 };
  const failures = [];
  if (
    recipientCount &&
    (!subject || !/^(mailto:[^@\s]+@[^@\s]+\.[^@\s]+|https:\/\/[^/\s]+)$/i.test(subject))
  ) {
    throw new Error("A valid Web Push contact URI is required for email alerts.");
  }
  const privateKey = recipientCount ? secrets.get("VAPID_PRIVATE_KEY") : "";
  if (recipientCount && !privateKey) {
    throw new Error("The VAPID_PRIVATE_KEY secret is not configured in Base44.");
  }

  for (const { message, preference, recipients } of targets) {
    let deliveryFailed = false;
    for (const subscription of recipients) {
      try {
        const result = await sendWebPush(
          subscription,
          alertContent(message, preference.folderName),
          { privateKey, subject }
        );
        if (result.status === 404 || result.status === 410) {
          await base44.asServiceRole.entities.PushSubscription.delete(subscription.id);
          stats.expired += 1;
          continue;
        }
        if (!result.ok) throw new Error(`Push service returned HTTP ${result.status}.`);
        stats.sent += 1;
      } catch (error) {
        deliveryFailed = true;
        stats.failed += 1;
        failures.push(`${message.id}: ${error?.message || "Push delivery failed."}`);
      }
    }

    if (!deliveryFailed) {
      await base44.asServiceRole.entities.MailMessage.update(message.id, {
        push_notified_at: new Date(now).toISOString(),
      });
      stats.processed += 1;
    }
  }

  if (failures.length) {
    throw new Error(
      `${stats.failed} email alert delivery${stats.failed === 1 ? "" : "ies"} failed: ${failures.join("; ")}`
    );
  }
  return stats;
}
