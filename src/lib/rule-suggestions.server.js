import { rulesForSource } from "@/lib/mailbox-rules";
import { suggestMailboxRules } from "@/lib/rule-suggestions";

export async function getRuleSuggestions(base44, source, setup, folders) {
  if (!source || source.startsWith("imap:")) return [];
  const [messagePage, rulePage] = await Promise.all([
    base44.asServiceRole.entities.MailMessage.filter(
      { source },
      { sort: "-received_at", limit: 150 }
    ),
    base44.asServiceRole.entities.FolderRule.filter({}, { limit: 200 }),
  ]);
  const messages = Array.isArray(messagePage) ? messagePage : messagePage?.items || [];
  const rawRules = Array.isArray(rulePage) ? rulePage : rulePage?.items || [];
  const dismissed = new Set(
    Array.isArray(setup?.dismissed_rule_suggestions) ? setup.dismissed_rule_suggestions : []
  );
  return suggestMailboxRules({
    messages,
    rules: rulesForSource(rawRules, source),
    folders,
    source,
  }).filter((suggestion) => !dismissed.has(suggestion.id));
}

