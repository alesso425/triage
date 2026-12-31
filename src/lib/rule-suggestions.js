const DAY_MS = 24 * 60 * 60 * 1000;
const STOP_WORDS = new Set([
  "a",
  "about",
  "and",
  "are",
  "for",
  "from",
  "has",
  "have",
  "hello",
  "in",
  "is",
  "it",
  "of",
  "on",
  "or",
  "the",
  "to",
  "update",
  "your",
]);

function normalizedSubject(value) {
  return String(value || "")
    .replace(/^\s*(?:(?:re|fw|fwd)\s*:\s*)+/i, "")
    .replace(/\b(?:invoice|ticket|order|case|ref)[\s:#-]*[a-z0-9-]{4,}\b/gi, " ")
    .replace(/\b\d+\b/g, " ")
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu)
    ?.filter((word) => word.length > 1 && !STOP_WORDS.has(word))
    .slice(0, 5)
    .join(" ") || "";
}

function titleCase(value) {
  return String(value || "")
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(" ")
    .slice(0, 40)
    .trim();
}

function senderName(message, email) {
  const name = String(message.from_name || "").trim();
  if (name) return titleCase(name.replace(/[<>"]/g, "").split(/\s+/).slice(0, 4).join(" "));
  return titleCase(email.split("@")[0].replace(/[._-]+/g, " "));
}

function existingRuleMatches(rules, matchValue) {
  const needle = matchValue.toLowerCase().trim();
  return rules.some((rule) => {
    const existing = String(rule.match_value || "").toLowerCase().trim();
    return existing && (existing === needle || existing.includes(needle) || needle.includes(existing));
  });
}

function dominantFolder(messages, folders) {
  const counts = new Map();
  for (const message of messages) {
    const name = String(message.folder || "Inbox").trim();
    if (name && name.toLowerCase() !== "inbox") {
      counts.set(name, (counts.get(name) || 0) + 1);
    }
  }
  const [name, count] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] || [];
  if (!name || count / messages.length < 0.6) return null;
  return folders.find((folder) => folder.name.toLowerCase() === name.toLowerCase())?.name || null;
}

// The grouping key is the subject's words with filler and reference numbers
// removed, which can read in a different order from the real subject ("Budget
// for Q4" becomes "budget q4"). A rule matches on the phrase it is given, so a
// key that appears nowhere in the actual subject would never fire: fall back to
// the word every grouped message does share.
function subjectMatchValue(messages, key) {
  const subjects = messages.map((message) =>
    String(message.subject || "").toLowerCase().replace(/\s+/g, " ")
  );
  if (subjects.some((subject) => subject.includes(key.toLowerCase()))) return key;

  const words = key.split(" ").filter(Boolean);
  const best = words
    .map((word) => [word, subjects.filter((subject) => subject.includes(word)).length])
    .sort((left, right) => right[1] - left[1] || right[0].length - left[0].length)[0];
  return best && best[1] ? best[0] : key;
}

function createSuggestion({ source, kind, key, messages, rules, folders, now }) {
  const latest = Math.max(...messages.map((message) => Date.parse(message.received_at)));
  const ageDays = Math.max(0, Math.floor((now - latest) / DAY_MS));
  const displayName = kind === "sender" ? senderName(messages[0], key) : titleCase(key);
  const matchValue = kind === "subject" ? subjectMatchValue(messages, key) : key;
  if (!matchValue || matchValue.length > 80 || existingRuleMatches(rules, matchValue)) return null;

  const targetFolder = dominantFolder(messages, folders);
  const suggestedFolder = targetFolder || displayName.slice(0, 40);
  if (!suggestedFolder) return null;
  const inboxCount = messages.filter(
    (message) => String(message.folder || "Inbox").toLowerCase() === "inbox"
  ).length;

  const confidence = Math.min(
    95,
    Math.round(
      52 +
        Math.min(messages.length, 8) * 4 +
        (targetFolder ? 12 : 0) +
        Math.max(0, 10 - ageDays)
    )
  );
  const groupLabel = kind === "sender" ? `from ${displayName}` : `about “${displayName}”`;
  const folderDetail = targetFolder
    ? `; ${messages.filter((message) => message.folder === targetFolder).length} already land in ${targetFolder}`
    : inboxCount / messages.length >= 0.6
      ? "; most are still in Inbox"
      : "; no current folder is a clear destination";

  return {
    id: `${source}:${kind}:${matchValue.toLowerCase()}`,
    source,
    kind,
    label: displayName,
    matchValue,
    targetFolder,
    suggestedFolder,
    confidence,
    count: messages.length,
    reason: `${messages.length} recent emails ${groupLabel}${folderDetail}.`,
  };
}

export function suggestMailboxRules({
  messages = [],
  rules = [],
  folders = [],
  source,
  now = Date.now(),
  limit = 3,
}) {
  if (!source || String(source).startsWith("imap:")) return [];
  const recent = messages.filter((message) => {
    const received = Date.parse(message.received_at);
    return Number.isFinite(received) && received <= now && now - received <= 30 * DAY_MS;
  });
  const groups = [];
  const addGroups = (kind, keyFor, minimum) => {
    const grouped = new Map();
    for (const message of recent) {
      const key = keyFor(message);
      if (!key) continue;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(message);
    }
    for (const [key, items] of grouped) {
      if (items.length >= minimum) {
        const suggestion = createSuggestion({ source, kind, key, messages: items, rules, folders, now });
        if (suggestion) groups.push(suggestion);
      }
    }
  };

  addGroups(
    "sender",
    (message) => {
      const email = String(message.from_email || "").trim().toLowerCase();
      return email.includes("@") && email.length <= 80 ? email : "";
    },
    4
  );
  addGroups("subject", (message) => normalizedSubject(message.subject), 3);

  return groups
    .sort((a, b) => b.confidence - a.confidence || b.count - a.count || a.id.localeCompare(b.id))
    .slice(0, Math.max(0, limit));
}