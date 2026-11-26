// Prepares an email body for the in-app reader: strips anything that can run or
// break the page, takes the images out of the body and returns them as a list.

const DROP_BLOCK =
  /<(script|style|iframe|object|embed|form|textarea|select|button|noscript|svg|math|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const DROP_TAG =
  /<\/?(script|style|iframe|object|embed|link|meta|base|input|frame|frameset|applet|template)\b[^>]*>/gi;
const IMG_TAG = /<img\b[^>]*>/gi;

function attrsOf(tag) {
  const map = {};
  const pattern = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  let match;
  while ((match = pattern.exec(tag))) {
    map[match[1].toLowerCase()] = match[3] ?? match[4] ?? match[5] ?? "";
  }
  return map;
}

function dimension(value) {
  const digits = String(value || "").replace(/[^\d]/g, "");
  return digits ? Number(digits) : 0;
}

function hostOf(href) {
  try {
    return new URL(href).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function anchorFor(html, index) {
  const before = html.slice(Math.max(0, index - 900), index);
  const open = before.toLowerCase().lastIndexOf("<a ");
  if (open === -1) return "";
  const segment = before.slice(open);
  if (/<\/a\s*>/i.test(segment)) return "";
  const close = segment.indexOf(">");
  if (close === -1) return "";
  const href = attrsOf(segment.slice(0, close + 1)).href || "";
  return /^https?:\/\//i.test(href) ? href : "";
}

function anchorText(html, index, tagLength) {
  const after = html.slice(index + tagLength, index + tagLength + 320);
  const close = after.search(/<\/a\s*>/i);
  if (close === -1) return "";
  const inner = after
    .slice(0, close)
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return inner.length > 2 && inner.length < 80 ? inner : "";
}

function collectImages(html) {
  const found = [];
  const seen = new Set();
  IMG_TAG.lastIndex = 0;
  let match;
  while ((match = IMG_TAG.exec(html))) {
    const tag = match[0];
    const map = attrsOf(tag);
    const src = String(map.src || "").trim();
    if (!src || src.startsWith("data:") || src.startsWith("cid:")) continue;

    const width = dimension(map.width);
    const height = dimension(map.height);
    if ((width && width <= 3) || (height && height <= 3)) continue;
    if (/1x1|spacer|pixel|beacon|\/open\?|track(ing)?\./i.test(src)) continue;
    if (seen.has(src)) continue;
    seen.add(src);

    const href = anchorFor(html, match.index);
    const caption = href ? anchorText(html, match.index, tag.length) : "";
    const alt = String(map.alt || "").trim();
    const title = String(map.title || "").trim();

    found.push({
      src,
      label: (alt || title || caption || (href ? "Banner image" : "Image")).slice(0, 90),
      href,
      host: hostOf(href),
      size: width && height ? `${width} × ${height}` : "",
    });
    if (found.length >= 12) break;
  }
  return found;
}

function stripDangerous(html) {
  return html
    .replace(/\son[a-z]+\s*=\s*("([^"]*)"|'([^']*)'|[^\s>]+)/gi, "")
    .replace(/(href|src|action)\s*=\s*(["'])\s*(?:javascript|data|vbscript):[^"']*\2/gi, '$1="#"');
}

function cleanText(value) {
  return String(value || "")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function prepareMailBody(html, text) {
  const source = String(html || "");

  if (!source.trim()) {
    return { html: "", text: cleanText(text), images: [] };
  }

  let working = source.replace(DROP_BLOCK, "").replace(DROP_TAG, "");
  const images = collectImages(working);
  working = stripDangerous(working.replace(IMG_TAG, ""));

  return { html: working, text: "", images };
}