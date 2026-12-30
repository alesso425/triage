// The backfill walks a mailbox one page at a time. Gmail and Outlook hand back
// their own page marker, and the timestamp is kept beside it as the fallback for
// the moment a provider forgets that marker. The cursor is stored as JSON so both
// survive between passes, and older bare-timestamp cursors still resume.

export function parseBackfillCursor(raw) {
  const text = String(raw || "");
  if (!text) return { token: "", next: "", before: "" };
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === "object") {
      return {
        token: typeof parsed.token === "string" ? parsed.token : "",
        next: typeof parsed.next === "string" ? parsed.next : "",
        before: parsed.before ? String(parsed.before) : "",
      };
    }
  } catch {
    // An older backfill stored a bare timestamp.
  }
  return { token: "", next: "", before: text };
}

export function encodeBackfillCursor({ token = "", next = "", before = "" } = {}) {
  const value = {};
  if (token) value.token = token;
  if (next) value.next = next;
  if (before) value.before = String(before);
  return JSON.stringify(value);
}

export function oldestStamp(records) {
  let oldest = "";
  for (const record of records) {
    if (!oldest || record.received_at < oldest) oldest = record.received_at;
  }
  return oldest;
}

// Gmail resumes from epoch seconds; Outlook from the timestamp it already stores.
export function epochSeconds(isoStamp) {
  if (!isoStamp) return "";
  const millis = new Date(isoStamp).getTime();
  return Number.isFinite(millis) ? String(Math.floor(millis / 1000)) : "";
}

// A pass is the end of the mailbox when the provider stops handing out a page
// marker, or when a mailbox without markers returns a short page.
export function pageHasMore({ count, batch, marker }) {
  if (!count) return false;
  if (marker !== undefined) return Boolean(marker);
  return count >= batch;
}