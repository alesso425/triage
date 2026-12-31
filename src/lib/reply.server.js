import {
  deleteGmailDraft,
  gmailRequest,
  saveGmailDraft,
} from "@/lib/gmail.server";
import {
  deleteOutlookDraft,
  graphRequest,
  saveOutlookDraft,
} from "@/lib/outlook.server";
import { sendSmtpMessage } from "@/lib/smtp.server";
import { assertOwnedAttachments } from "@/lib/attachments.server";
import { fetchMessageDetail } from "@/lib/message-detail.server";
import { simplifiedThread } from "@/lib/mail-text";
import {
  deleteImapDraftOn,
  saveImapDraftOn,
  withImap,
} from "@/lib/imap.server";

const TYPES = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  csv: "text/csv",
  txt: "text/plain",
  md: "text/markdown",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  zip: "application/zip",
};

function contentTypeFor(name) {
  const extension = String(name || "").split(".").pop()?.toLowerCase() || "";
  return TYPES[extension] || "application/octet-stream";
}

function randomToken() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

function base64OfBytes(bytes) {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index]);
  }
  return btoa(binary);
}

function base64OfText(value) {
  return base64OfBytes(new TextEncoder().encode(String(value || "")));
}

function wrap76(value) {
  return value.replace(/.{1,76}/g, (line) => `${line}\r\n`).trimEnd();
}

function encodeHeader(value) {
  const text = String(value || "");
  return /^[\x20-\x7E]*$/.test(text) ? text : `=?UTF-8?B?${base64OfText(text)}?=`;
}

function escapeHtml(value) {
  return String(value || "").replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]
  );
}

function splitAddresses(value) {
  return String(value || "")
    .replace(/[\r\n]+/g, " ")
    .split(/[,;]/)
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 10);
}

function emailOf(address) {
  const match = String(address || "").match(/<([^>]+)>/);
  if (match) return match[1].trim();
  return String(address || "").includes("@") ? String(address).trim() : "";
}

function replySubject(subject) {
  const text = String(subject || "").trim() || "(no subject)";
  return /^re:/i.test(text) ? text : `Re: ${text}`;
}

function messageIdFor(message) {
  const domain = String(message.from || "").split("@")[1] || "triage.local";
  return `<${randomToken()}@${domain}>`;
}

// The reply as the recipient reads it: what the user typed, then a shortened
// version of the message being answered.
function buildBodies(body, detail, dateLabel) {
  const thread = simplifiedThread(detail, 1800);
  const quoted = escapeHtml(thread.text).replace(/\n/g, "<br>");
  const written = escapeHtml(body).replace(/\n/g, "<br>");

  const html = `<div style="font-family:Helvetica,Arial,sans-serif;font-size:14px;line-height:1.6;color:#111111">${written}</div>
<div style="margin-top:20px;padding-left:12px;border-left:2px solid #d9d9d9;font-family:Helvetica,Arial,sans-serif;font-size:13px;line-height:1.55;color:#6b7280">
<p style="margin:0 0 8px">On ${escapeHtml(dateLabel)}, ${escapeHtml(detail.from_name)}${
    detail.from_email ? ` &lt;${escapeHtml(detail.from_email)}&gt;` : ""
  } wrote:</p>
<blockquote style="margin:0">${quoted}</blockquote></div>`;

  const text = `${body}\n\nOn ${dateLabel}, ${detail.from_name}${
    detail.from_email ? ` <${detail.from_email}>` : ""
  } wrote:\n${thread.text
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n")}`;

  return { html, text };
}

function buildMime(message) {
  const altBoundary = `alt_${randomToken()}`;
  const mixedBoundary = `mix_${randomToken()}`;
  const domain = String(message.from || "").split("@")[1] || "triage.local";

  const alternative = [
    `--${altBoundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    wrap76(base64OfText(message.text)),
    `--${altBoundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    wrap76(base64OfText(message.html)),
    `--${altBoundary}--`,
    "",
  ].join("\r\n");

  const headers = [
    `From: ${message.from}`,
    message.to.length ? `To: ${message.to.join(", ")}` : "",
    message.cc.length ? `Cc: ${message.cc.join(", ")}` : "",
    message.bcc.length ? `Bcc: ${message.bcc.join(", ")}` : "",
    `Subject: ${encodeHeader(message.subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: ${message.messageId || `<${randomToken()}@${domain}>`}`,
    message.inReplyTo ? `In-Reply-To: ${message.inReplyTo}` : "",
    message.references ? `References: ${message.references}` : "",
    "MIME-Version: 1.0",
    `Content-Type: multipart/${message.attachments.length ? "mixed" : "alternative"}; boundary="${
      message.attachments.length ? mixedBoundary : altBoundary
    }"`,
    "",
  ]
    .filter(Boolean)
    .join("\r\n");

  if (!message.attachments.length) return `${headers}\r\n${alternative}`;

  const parts = message.attachments.map((file) =>
    [
      `--${mixedBoundary}`,
      `Content-Type: ${file.contentType}; name="${encodeHeader(file.name)}"`,
      "Content-Transfer-Encoding: base64",
      `Content-Disposition: attachment; filename="${encodeHeader(file.name)}"`,
      "",
      wrap76(base64OfBytes(file.bytes)),
      "",
    ].join("\r\n")
  );

  return [
    headers,
    "",
    `--${mixedBoundary}`,
    `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
    "",
    alternative,
    ...parts,
    `--${mixedBoundary}--`,
    "",
  ].join("\r\n");
}

// Only a file this visitor recorded as their own upload may be signed and read.
// The caller's file_uri is checked against that visitor's records, never trusted.
async function readUploadedFile(base44, item) {
  const [owned] = await assertOwnedAttachments(base44, [item]);
  const { signed_url } = await base44.asServiceRole.integrations.Core.CreateFileSignedUrl({
    file_uri: owned.file_uri,
    expires_in: 120,
  });
  const response = await fetch(signed_url);
  if (!response.ok) throw new Error(`Couldn’t read the attachment “${item.name}”.`);
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength > 8 * 1024 * 1024) {
    throw new Error(`“${item.name}” is larger than 8 MB.`);
  }
  return {
    name: item.name,
    contentType: contentTypeFor(item.name),
    bytes: new Uint8Array(buffer),
  };
}

async function sendWithGmail(entry, message) {
  const token = entry.connection.accessToken;
  const payload = {
    raw: base64OfText(buildMime(message)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""),
  };
  if (message.threadId) payload.threadId = message.threadId;

  await gmailRequest(token, "/messages/send", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

function toRecipient(address) {
  const email = emailOf(address);
  const name = String(address).replace(/<[^>]*>/, "").replace(/^"|"$/g, "").trim();
  return { emailAddress: { address: email, name: name || email } };
}

async function sendWithOutlook(entry, record, message) {
  const token = entry.connection.accessToken;
  const id = encodeURIComponent(String(record.external_id || ""));

  // createReply keeps the message in its conversation, with the original quoted.
  const draft = await graphRequest(token, `/me/messages/${id}/createReply`, {
    method: "POST",
    body: JSON.stringify({}),
  });
  const draftId = draft?.id;
  if (!draftId) throw new Error("Outlook didn’t open a reply for this email.");
  const path = `/me/messages/${encodeURIComponent(draftId)}`;

  await graphRequest(token, path, {
    method: "PATCH",
    body: JSON.stringify({
      body: { contentType: "HTML", content: message.html },
      toRecipients: message.to.map(toRecipient),
      ccRecipients: message.cc.map(toRecipient),
      bccRecipients: message.bcc.map(toRecipient),
    }),
  });

  for (const file of message.attachments) {
    await graphRequest(token, `${path}/attachments`, {
      method: "POST",
      body: JSON.stringify({
        "@odata.type": "#microsoft.graph.fileAttachment",
        name: file.name,
        contentType: file.contentType,
        contentBytes: base64OfBytes(file.bytes),
      }),
    });
  }

  await graphRequest(token, `${path}/send`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

async function sendWithImap(entry, message) {
  const recipients = [...message.to, ...message.cc, ...message.bcc]
    .map(emailOf)
    .filter(Boolean);
  if (!recipients.length) throw new Error("There’s no address to send the reply to.");

  await sendSmtpMessage(entry.config, {
    from: emailOf(message.from),
    recipients,
    raw: buildMime(message),
  });
}

async function composeReplyMessage(base44, entry, record, input) {
  const detail = await fetchMessageDetail(entry, record);
  const attachments = [];
  for (const item of input.attachments ?? []) {
    attachments.push(await readUploadedFile(base44, item));
  }

  const to = splitAddresses(record.from_email);
  if (!to.length) throw new Error("This email has no sender address to reply to.");

  const dateLabel = new Date(detail.date || record.received_at || Date.now()).toLocaleString(
    "en-US",
    { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }
  );

  const message = {
    from: entry.account?.email || record.account_email || "",
    to,
    cc: splitAddresses(input.cc),
    bcc: splitAddresses(input.bcc),
    subject: replySubject(record.subject),
    inReplyTo: record.message_id ? `<${record.message_id}>` : "",
    references: record.message_id ? `<${record.message_id}>` : "",
    attachments,
    messageId: messageIdFor({ from: entry.account?.email || record.account_email || "" }),
    ...buildBodies(input.body, detail, dateLabel),
  };

  if (entry.provider === "gmail") {
    const id = String(record.external_id || "").replace(/^gmail:/, "");
    const original = await gmailRequest(
      entry.connection.accessToken,
      `/messages/${id}?format=minimal`
    ).catch(() => null);
    message.threadId = original?.threadId || "";
  }
  return message;
}

// Sends the reply through whichever provider holds the message.
export async function deliverReply(base44, entry, record, input) {
  const message = await composeReplyMessage(base44, entry, record, input);
  if (entry.provider === "gmail") await sendWithGmail(entry, message);
  else if (entry.provider === "outlook") await sendWithOutlook(entry, record, message);
  else await sendWithImap(entry, message);

  return { sent: true, to: message.to[0], attachments: message.attachments.length };
}

async function sendNewWithGmail(entry, message) {
  await gmailRequest(entry.connection.accessToken, "/messages/send", {
    method: "POST",
    body: JSON.stringify({
      raw: base64OfText(buildMime(message))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, ""),
    }),
  });
}

async function sendNewWithOutlook(entry, message) {
  await graphRequest(entry.connection.accessToken, "/me/sendMail", {
    method: "POST",
    body: JSON.stringify({
      message: {
        subject: message.subject,
        body: { contentType: "HTML", content: message.html },
        toRecipients: message.to.map(toRecipient),
        ccRecipients: message.cc.map(toRecipient),
        bccRecipients: message.bcc.map(toRecipient),
        attachments: message.attachments.map((file) => ({
          "@odata.type": "#microsoft.graph.fileAttachment",
          name: file.name,
          contentType: file.contentType,
          contentBytes: base64OfBytes(file.bytes),
        })),
      },
      saveToSentItems: true,
    }),
  });
}

async function composeNewMessage(base44, entry, input, requireRecipient = false) {
  const attachments = [];
  for (const item of input.attachments ?? []) {
    attachments.push(await readUploadedFile(base44, item));
  }

  const to = splitAddresses(input.to);
  if (requireRecipient && !to.length) throw new Error("Add at least one recipient.");

  const message = {
    from: entry.account?.email || "",
    to,
    cc: splitAddresses(input.cc),
    bcc: splitAddresses(input.bcc),
    subject: String(input.subject || "").trim() || "(no subject)",
    inReplyTo: "",
    references: "",
    attachments,
    messageId: messageIdFor({ from: entry.account?.email || "" }),
    html: `<div style="font-family:Helvetica,Arial,sans-serif;font-size:14px;line-height:1.6;color:#111111">${escapeHtml(
      input.body
    ).replace(/\n/g, "<br>")}</div>`,
    text: input.body,
  };

  return message;
}

// A brand-new message, sent from the mailbox the app is showing.
export async function deliverNewMessage(base44, entry, input) {
  const message = await composeNewMessage(base44, entry, input, true);
  if (entry.provider === "gmail") await sendNewWithGmail(entry, message);
  else if (entry.provider === "outlook") await sendNewWithOutlook(entry, message);
  else await sendWithImap(entry, message);

  return { sent: true, to: message.to[0], attachments: message.attachments.length };
}

export async function saveProviderDraft(base44, entry, record, input, previous = {}) {
  const message =
    input.draft_type === "reply"
      ? await composeReplyMessage(base44, entry, record, input)
      : await composeNewMessage(base44, entry, input);

  if (entry.provider === "gmail") {
    const raw = base64OfText(buildMime(message))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    const draft = await saveGmailDraft(
      entry.connection.accessToken,
      raw,
      previous.provider_id || "",
      message.threadId || ""
    );
    if (!draft?.id) throw new Error("Gmail did not return a draft ID.");
    return { provider_id: draft.id, provider_folder: "" };
  }

  if (entry.provider === "outlook") {
    const providerId = await saveOutlookDraft(
      entry.connection.accessToken,
      previous.provider_id || "",
      input.draft_type === "reply" ? record.external_id : "",
      {
        ...message,
        toRecipients: message.to.map(toRecipient),
        ccRecipients: message.cc.map(toRecipient),
        bccRecipients: message.bcc.map(toRecipient),
        attachments: message.attachments.map((file) => ({
          ...file,
          contentBytes: base64OfBytes(file.bytes),
        })),
      }
    );
    return { provider_id: providerId, provider_folder: "" };
  }

  const providerId = message.messageId.replace(/^<|>$/g, "");
  return withImap(entry.config, (client) =>
    saveImapDraftOn(
      client,
      buildMime(message),
      providerId,
      previous.provider_id || "",
      previous.provider_folder || ""
    )
  );
}

export async function deleteProviderDraft(entry, draft) {
  if (!draft.provider_id) return;
  if (entry.provider === "gmail") {
    await deleteGmailDraft(entry.connection.accessToken, draft.provider_id);
    return;
  }
  if (entry.provider === "outlook") {
    await deleteOutlookDraft(entry.connection.accessToken, draft.provider_id);
    return;
  }
  await withImap(entry.config, (client) =>
    deleteImapDraftOn(
      client,
      draft.provider_folder || "Drafts",
      draft.provider_id
    )
  );
}