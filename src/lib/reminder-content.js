function countLabel(value, singular, plural) {
  const count = Number(value) || 0;
  return `${count} ${count === 1 ? singular : plural}`;
}

export function reminderContent(kind, date, counts = {}) {
  const replies = Number(counts.replies) || 0;
  const important = Number(counts.important) || 0;
  if (kind === "morning") {
    return {
      title: "Good morning!",
      body: `Your Triage is ready: ${countLabel(replies, "message needs a reply", "messages need a reply")}, ${countLabel(important, "important email to look at", "important emails to look at")}.`,
      tag: `triage-morning-${date}`,
      url: "/",
    };
  }
  if (kind === "bedtime") {
    return {
      title: "Evening!",
      body: `You have ${countLabel(important, "important email to keep track of", "important emails to keep track of")}.`,
      tag: `triage-bedtime-${date}`,
      url: "/",
    };
  }
  throw new Error("Unsupported Triage reminder type.");
}

export function hasAttention(counts) {
  return Number(counts.replies) > 0 || Number(counts.important) > 0;
}
