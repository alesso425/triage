export function ruleMatchesSource(rule, source) {
  return !rule.source || rule.source === source;
}

export function rulesForSource(rules, source) {
  const keyFor = (rule) =>
    `${String(rule.target_folder || "").toLowerCase()}\0${String(rule.match_value || "").toLowerCase().trim()}`;
  const scoped = rules.filter((rule) => rule.source === source);
  const scopedKeys = new Set(scoped.map(keyFor));
  return rules.filter((rule) => {
    if (rule.source === source) return true;
    if (rule.source) return false;
    return !scopedKeys.has(keyFor(rule));
  });
}

export function gmailFilterPayload(matchValue, labelId) {
  const phrase = String(matchValue).trim().replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return {
    criteria: { query: `"${phrase}"` },
    action: { addLabelIds: [labelId], removeLabelIds: ["INBOX"] },
  };
}

export function outlookRuleConditions(matchValue) {
  return [
    { bodyOrSubjectContains: [matchValue] },
    { senderContains: [matchValue] },
  ];
}
