// A small MIME reader for IMAP: enough to pull a message's text, its HTML and
// the names and sizes of its attachments out of the raw RFC 822 source.

function splitHead(raw) {
  const text = String(raw || "");
  const match = text.match(/\r?\n\r?\n/);
  if (!match) return { head: text, body: "" };
  return {
    head: text.slice(0, match.index),
    body: text.slice(match.index + match[0].length),
  };
}

function parseHeaderLines(text) {
  const headers = {};
  const unfolded = String(text || "").replace(/\r?\n[ \t]+/g, " ");
  for (const line of unfolded.split(/\r?\n/)) {
    const index = line.indexOf(":");
    if (index === -1) continue;
    const key = line.slice(0, index).trim().toLowerCase();
    if (!key || headers[key] !== undefined) continue;
    headers[key] = line.slice(index + 1).trim();
  }
  return headers;
}

function contentTypeOf(headers) {
  const raw = String(headers["content-type"] || "text/plain");
  const [type, ...rest] = raw.split(";");
  const params = {};
  for (const piece of rest) {
    const match = piece.match(/^\s*([^=]+)=(?:"([^"]*)"|([^;]*))\s*$/);
    if (match) params[match[1].trim().toLowerCase()] = (match[2] ?? match[3] ?? "").trim();
  }
  return { type: type.trim().toLowerCase(), params };
}

export function decodeWords(value) {
  return String(value || "").replace(
    /=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g,
    (whole, charset, encoding, data) => {
      try {
        const bytes =
          encoding.toUpperCase() === "B"
            ? base64Bytes(data)
            : quotedPrintableBytes(data.replace(/_/g, " "));
        return new TextDecoder(String(charset).toLowerCase()).decode(bytes);
      } catch {
        return whole;
      }
    }
  );
}

function base64Bytes(data) {
  const clean = String(data || "").replace(/[^A-Za-z0-9+/=]/g, "");
  try {
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
  } catch {
    return new Uint8Array(0);
  }
}

function quotedPrintableBytes(data) {
  const text = String(data || "").replace(/=\r?\n/g, "");
  const bytes = [];
  for (let index = 0; index < text.length; index += 1) {
    const pair = text.slice(index + 1, index + 3);
    if (text[index] === "=" && /^[0-9A-Fa-f]{2}$/.test(pair)) {
      bytes.push(Number.parseInt(pair, 16));
      index += 2;
    } else {
      bytes.push(text.charCodeAt(index) & 0xff);
    }
  }
  return Uint8Array.from(bytes);
}

function decodeBytes(bytes, charset) {
  try {
    return new TextDecoder(String(charset || "utf-8").toLowerCase()).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

function filenameOf(headers) {
  const disposition = String(headers["content-disposition"] || "");
  const named = disposition.match(/filename\*?=(?:"([^"]*)"|([^;]*))/i);
  const typed = String(headers["content-type"] || "").match(/\bname=(?:"([^"]*)"|([^;]*))/i);
  const raw = named?.[1] || named?.[2] || typed?.[1] || typed?.[2] || "";
  return decodeWords(raw.trim());
}

function decodePart(body, headers) {
  const encoding = String(headers["content-transfer-encoding"] || "")
    .toLowerCase()
    .trim();
  const { type, params } = contentTypeOf(headers);
  const bytes =
    encoding === "base64"
      ? base64Bytes(body)
      : encoding === "quoted-printable"
        ? quotedPrintableBytes(body)
        : new TextEncoder().encode(String(body || ""));
  return { type, bytes, text: decodeBytes(bytes, params.charset) };
}

function splitParts(body, boundary) {
  return String(body || "")
    .split(`--${boundary}`)
    .slice(1)
    .filter((chunk) => chunk.trim() && !chunk.trim().startsWith("--"));
}

function walk(raw, state, depth = 0) {
  if (depth > 6) return;
  const { head, body } = splitHead(raw);
  const headers = parseHeaderLines(head);
  const { type, params } = contentTypeOf(headers);
  if (depth === 0) state.headers = headers;

  if (type.startsWith("multipart/") && params.boundary) {
    for (const chunk of splitParts(body, params.boundary)) walk(chunk, state, depth + 1);
    return;
  }

  const filename = filenameOf(headers);
  const decoded = decodePart(body, headers);

  // A named part is a real attachment; unnamed inline images stay out of the list.
  if (filename) {
    if (state.attachments.length < 20) {
      state.attachments.push({
        name: filename,
        size: decoded.bytes.length,
        contentType: decoded.type,
      });
    }
    return;
  }

  if (decoded.type === "text/html" && !state.html) {
    state.html = decoded.text;
    return;
  }
  if (decoded.type === "text/plain" && !state.text) state.text = decoded.text;
}

export function parseMimeMessage(raw) {
  const state = { headers: {}, text: "", html: "", attachments: [] };
  walk(String(raw || ""), state);
  return state;
}