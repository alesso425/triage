function timestamp(value) {
  const parsed = Date.parse(value || "");
  return Number.isFinite(parsed) ? parsed : null;
}

function isAfterPreference(message, preference) {
  const createdAt = timestamp(message.created_date);
  const enabledAt = timestamp(preference?.notify_since);
  return preference?.notify_enabled === true && createdAt !== null && enabledAt !== null && createdAt >= enabledAt;
}

export function getMailAlertPreference(message, folders, rules) {
  if (!message?.id || message.push_notified_at) return null;
  const folder = folders.find(
    (item) => (item.source || "outlook") === message.source && item.name === message.folder
  );
  const folderEnabled = isAfterPreference(message, folder);
  const rule = rules.find(
    (item) =>
      item.id === message.notification_rule_id &&
      item.enabled === true &&
      (!item.source || item.source === message.source) &&
      item.target_folder === message.folder
  );
  const ruleEnabled = isAfterPreference(message, rule);
  if (!folderEnabled && !ruleEnabled) return null;
  return { folderName: folder?.name || message.folder || "Inbox" };
}

export function eligibleMailAlertRecipients(message, subscriptions) {
  const createdAt = timestamp(message.created_date);
  if (createdAt === null) return [];
  return subscriptions.filter((subscription) => {
    const enabledAt = timestamp(subscription.mail_alerts_since);
    return enabledAt === null || createdAt >= enabledAt;
  });
}
