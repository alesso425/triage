// There is no sign-in: the browser carries a private visitor id, and every
// mailbox, message, folder, rule and setting is stored against it. Connecting a
// mailbox on Setup Triage is what makes that visitor's mailboxes theirs.
const COOKIE = "mi_visitor";
const MAX_AGE = 60 * 60 * 24 * 365 * 2;

function readCookie() {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(/(?:^|;\s*)fi_visitor=([^;]+)/);
  return match ? match[1] : null;
}

function makeId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

// Creates the id on the first visit and returns it on every later call. Called
// before the first server request so a page and its menu share one visitor.
export function ensureVisitorId() {
  if (typeof document === "undefined") return "";
  const match = document.cookie.match(/(?:^|;\s*)fi_visitor=([^;]+)/);
  if (match) return match[1];
  const id =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  document.cookie = `fi_visitor=${id}; path=/; max-age=${60 * 60 * 24 * 365 * 2}; samesite=lax`;
  return id;
}