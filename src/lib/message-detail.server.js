import { gmailRequest } from "@/lib/gmail.server";
import { graphRequest } from "@/lib/outlook.server";
import { withImap } from "@/lib/imap.server";
import { decodeWords, parseMimeMessage } from "@/lib/mime.server";
import { prepareMailBody } from "@/lib/mail-html.server";

function quote(value) {
  return `"${String(value ?? "").replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function headerValue(headers, name) {
  const found = (headers ?? []).find(
    (header) => header.name?.toLowerCase() === name.toLowerCase()
  );
  return found?.value || "";
}

function addressList(value) {
  return decodeWords(value || "")
    .split(",")
    .map((part) => part.trim().replace(/^"|"$/g, ""))
    .filter(Boolean)
    .slice(0, 12);
}

function decodeBase64Url(data) {
  try {
    const binary = atob(String(data || "").replace(/-/g, "+").replace(/_/g, "/"));
    return new TextDecoder("utf-8").decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
  } catch {
    return "";
  }
}

function gmailPartBody(part, mime, depth = 0) {
  if (!part || depth > 8) return "";
  if (part.mimeType === mime && part.body?.data) return decodeBase64Url(part.body.data);
  for (const child of part.parts ?? []) {
    const found = gmailPartBody(child, mime, depth + 1);
    if (found) return found;
  }
  return "";
}

function gmailAttachments(part, found = []) {
  if (!part) return found;
  const inline = (part.headers ?? []).some(
    (header) => header.name?.toLowerCase() === "content-id"
  );
  if (part.filename && !inline && found.length < 20) {
    found.push({
      name: part.filename,
      size: Number(part.body?.size || 0),
      contentType: part.mimeType || "",
    });
  }
  for (const child of part.parts ?? []) gmailAttachments(child, found);
  return found;
}

async function gmailDetail(entry, record) {
  const id = String(record.external_id || "").replace(/^gmail:/, "");
  const message = await gmailRequest(entry.connection.accessToken, `/messages/${id}?format=full`);
  const headers = message?.payload?.headers ?? [];

  return {
    to: addressList(headerValue(headers, "To")),
    cc: addressList(headerValue(headers, "Cc")),
    date: message?.internalDate ? new Date(Number(message.internalDate)).toISOString() : "",
    html: gmailPartBody(message?.payload, "text/html"),
    text: gmailPartBody(message?.payload, "text/plain"),
    attachments: gmailAttachments(message?.payload),
  };
}

function recipientLabel(recipient) {
  const address = recipient?.emailAddress ?? {};
  if (address.name && address.name !== address.address) {
    return `${address.name} <${address.address}>`;
  }
  return address.address || address.name || "";
}

async function outlookDetail(entry, record) {
  const token = entry.connection.accessToken;
  const id = encodeURIComponent(String(record.external_id || ""));
  const message = await graphRequest(
    token,
    `/me/messages/${id}?$select=toRecipients,ccRecipients,receivedDateTime,sentDateTime,body,hasAttachments`
  );

  const attachments = message?.hasAttachments
    ? (
        await graphRequest(
          token,
          `/me/messages/${id}/attachments?$select=name,size,contentType,isInline`
        )
      )?.value ?? []
    : [];

  const body = message?.body ?? {};

  return {
    to: (message?.toRecipients ?? []).map(recipientLabel).filter(Boolean),
    cc: (message?.ccRecipients ?? []).map(recipientLabel).filter(Boolean),
    date: message?.receivedDateTime || message?.sentDateTime || "",
    html: body.contentType === "html" ? body.content : "",
    text: body.contentType === "text" ? body.content : "",
    attachments: attachments
      .filter((item) => item?.name && !item.isInline)
      .slice(0, 20)
      .map((item) => ({
        name: item.name,
        size: Number(item.size || 0),
        contentType: item.contentType || "",
      })),
  };
}

async function imapDetail(entry, record) {
  const uid = String(record.external_id || "").split(":").pop();
  const folder = record.folder && record.folder !== "Inbox" ? record.folder : "INBOX";

  const source = await withImap(entry.config, async (client) => {
    await client.command(`SELECT ${quote(folder)}`).catch(() => client.command('SELECT "INBOX"'));

    const read = async (targetUid) => {
      const responses = await client.command(`UID FETCH ${targetUid} (BODY.PEEK[])`).catch(() => []);
      return responses.find((item) => item.literals?.length)?.literals[0] || "";
    };

    let raw = uid ? await read(uid) : "";
    if (!raw && record.message_id) {
      const found = await client
        .command(`UID SEARCH HEADER Message-ID ${quote(`<${record.message_id}>`)}`)
        .catch(() => []);
      const line = found.map((item) => item.text).find((text) => /^\* SEARCH/i.test(text)) || "";
      const foundUid = line.replace(/^\* SEARCH/i, "").trim().split(/\s+/).filter(Boolean)[0];
      if (foundUid) raw = await read(foundUid);
    }
    return raw;
  });

  const parsed = parseMimeMessage(source);
  return {
    to: addressList(parsed.headers.to),
    cc: addressList(parsed.headers.cc),
    date: parsed.headers.date || record.received_at || "",
    html: parsed.html,
    text: parsed.text,
    attachments: parsed.attachments,
  };
}

// Loads one message in full from whichever provider holds it. Nothing here is
// stored: the body lives only in this response.
export async function fetchMessageDetail(entry, record) {
  let raw;
  if (entry.provider === "gmail") raw = await gmailDetail(entry, record);
  else if (entry.provider === "outlook") raw = await outlookDetail(entry, record);
  else raw = await imapDetail(entry, record);

  const prepared = prepareMailBody(raw.html, raw.text);

  return {
    subject: record.subject || "(no subject)",
    from_name: record.from_name || record.from_email || "Unknown sender",
    from_email: record.from_email || "",
    to: raw.to ?? [],
    cc: raw.cc ?? [],
    date: raw.date || record.received_at || "",
    bodyHtml: prepared.html,
    bodyText: prepared.text,
    images: prepared.images,
    attachments: raw.attachments ?? [],
  };
}