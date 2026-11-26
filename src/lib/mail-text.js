// Turns an email body into plain text, shared by the server (building the quoted
// thread of a reply) and the browser (showing the thread in the reply box).

export function plainFromHtml(html) {
  return String(html || "")
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6]|blockquote)>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function simplifiedThread(detail, limit = 900) {
  const text = String(detail?.bodyText || "").trim() || plainFromHtml(detail?.bodyHtml);
  if (!text) return { text: "", truncated: false };
  const cut = text.slice(0, limit).trim();
  return { text: cut, truncated: text.length > cut.length };
}