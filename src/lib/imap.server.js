import { connect } from "node:tls";
import { normalizeImapConnectionTarget, resolvePublicAddress } from "./imap-target.js";
import { stripCommandLine } from "./command-safety.js";

const TIMEOUT_MS = 20000;

// A quoted value must not carry a line break: the server reads each CRLF as the
// end of a command, so a folder or mailbox name could otherwise append one.
export function quote(value) {
  return `"${stripCommandLine(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

// A tiny buffered reader over the socket: IMAP is line based, but responses can
// embed literals ({123}\r\n<123 bytes>) that must be read by length.
export function createReader(socket) {
  let buffer = Buffer.alloc(0);
  let notify = null;
  let closed = false;
  let failure = null;

  const wake = () => {
    const pending = notify;
    notify = null;
    if (pending) pending();
  };

  socket.on("data", (chunk) => {
    buffer = Buffer.concat([buffer, Buffer.from(chunk)]);
    wake();
  });
  socket.on("close", () => {
    closed = true;
    wake();
  });
  socket.on("error", (error) => {
    failure = error;
    closed = true;
    wake();
  });

  const waitForData = () => {
    if (failure) return Promise.reject(failure);
    if (closed) return Promise.reject(new Error("The mail server closed the connection."));
    return new Promise((resolve) => {
      notify = resolve;
    });
  };

  const readLine = async () => {
    for (;;) {
      const index = buffer.indexOf(0x0a);
      if (index !== -1) {
        const line = buffer.subarray(0, index).toString("utf8");
        buffer = buffer.subarray(index + 1);
        return line.replace(/\r$/, "");
      }
      await waitForData();
    }
  };

  const readBytes = async (count) => {
    while (buffer.length < count) await waitForData();
    const text = buffer.subarray(0, count).toString("utf8");
    buffer = buffer.subarray(count);
    return text;
  };

  return { readLine, readBytes };
}

export function createClient(socket, io) {
  let counter = 0;

  const readLogicalLine = async () => {
    let text = "";
    const literals = [];
    for (;;) {
      const line = await io.readLine();
      const literal = line.match(/\{(\d+)\+?\}$/);
      if (!literal) return { text: text + line, literals };
      text += `${line.slice(0, literal.index)}\u0000${literals.length}\u0000`;
      literals.push(await io.readBytes(Number(literal[1])));
    }
  };

  const command = async (text, literal) => {
    const tag = `A${++counter}`;
    const literalBytes =
      literal === undefined ? null : new TextEncoder().encode(String(literal));
    socket.write(
      `${tag} ${text}${literalBytes ? ` {${literalBytes.byteLength}}` : ""}\r\n`
    );
    const responses = [];
    for (;;) {
      const line = await readLogicalLine();
      if (literalBytes && line.text.startsWith("+")) {
        socket.write(Buffer.from(literalBytes));
        socket.write("\r\n");
        continue;
      }
      if (line.text.startsWith(`${tag} `)) {
        if (!/ OK/i.test(line.text.slice(tag.length))) {
          throw new Error(
            line.text
              .slice(tag.length)
              .replace(/^\s*(NO|BAD)\s*/i, "")
              .trim()
          );
        }
        responses.push(line);
        return responses;
      }
      responses.push(line);
    }
  };

  return { command };
}

export async function withImap(config, run) {
  const target = normalizeImapConnectionTarget(config?.host, config?.port);
  // Resolved and checked once, then dialled by address with SNI pinned to the
  // hostname: a name that changes between the check and the connect can't
  // reach a private network, and the certificate is still verified for the name.
  const address = await resolvePublicAddress(target.host);

  const socket = connect({ host: address, port: target.port, servername: target.host });
  try {
    socket.setTimeout?.(TIMEOUT_MS, () => {
      socket.destroy(new Error("The mail server took too long to answer."));
    });
  } catch {
    // setTimeout is optional in some runtimes
  }

  const io = createReader(socket);

  try {
    await new Promise((resolve, reject) => {
      socket.once("connect", resolve);
      socket.once("error", reject);
    });

    const greeting = await io.readLine();
    if (!/^\* (OK|PREAUTH)/i.test(greeting)) {
      throw new Error(`The server refused the connection: ${greeting.slice(0, 90)}`);
    }

    const client = createClient(socket, io);
    if (!/^\* PREAUTH/i.test(greeting)) {
      await client.command(`LOGIN ${quote(config.username)} ${quote(config.password)}`);
    }

    return await run(client);
  } finally {
    try {
      socket.write("A0 LOGOUT\r\n");
    } catch {
      // already gone
    }
    try {
      socket.destroy();
    } catch {
      // already gone
    }
  }
}

function parseListResponse({ text, literals }) {
  const match = text.match(/^\* LIST \(([^)]*)\) (NIL|"(?:[^"\\]|\\.)*") (.+)$/i);
  if (!match) return null;
  const flags = match[1].toLowerCase();
  if (flags.includes("\\noselect")) return null;

  const delimiter = match[2].toUpperCase() === "NIL" ? "/" : match[2].slice(1, -1);
  const raw = match[3].trim();

  let path;
  if (raw.startsWith('"')) {
    path = raw.slice(1, raw.lastIndexOf('"')).replace(/\\(.)/g, "$1");
  } else if (raw.includes("\u0000")) {
    path = literals[Number(raw.replaceAll("\u0000", ""))] ?? "";
  } else {
    path = raw;
  }
  if (!path) return null;

  return { path, name: path.split(delimiter).pop() || path, flags, delimiter };
}

function uidsFrom(responses) {
  const line = responses.map((item) => item.text).find((text) => /^\* SEARCH/i.test(text));
  if (!line) return [];
  return line
    .replace(/^\* SEARCH/i, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function decodeMimeWords(value) {
  return String(value || "").replace(
    /=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g,
    (whole, charset, encoding, data) => {
      try {
        const bytes =
          encoding.toUpperCase() === "B"
            ? Uint8Array.from(atob(data), (char) => char.charCodeAt(0))
            : Uint8Array.from(
                data
                  .replace(/_/g, " ")
                  .replace(/=([0-9A-Fa-f]{2})/g, (match, hex) =>
                    String.fromCharCode(Number.parseInt(hex, 16))
                  ),
                (char) => char.charCodeAt(0)
              );
        return new TextDecoder(String(charset).toLowerCase()).decode(bytes);
      } catch {
        return whole;
      }
    }
  );
}

function parseHeaders(raw) {
  const headers = {};
  const unfolded = String(raw || "").replace(/\r?\n[ \t]+/g, " ");
  for (const line of unfolded.split(/\r?\n/)) {
    const index = line.indexOf(":");
    if (index === -1) continue;
    const key = line.slice(0, index).trim().toLowerCase();
    if (!key || headers[key]) continue;
    headers[key] = line.slice(index + 1).trim();
  }
  return headers;
}

function parseSender(value) {
  const text = decodeMimeWords(value).trim();
  const match = text.match(/^(.*)<([^>]+)>$/);
  if (match) {
    const name = match[1].trim().replace(/^"|"$/g, "");
    return { name: name || match[2].trim(), email: match[2].trim() };
  }
  return { name: text || "Unknown sender", email: text.includes("@") ? text : "" };
}

function parseFetchResponse({ text, literals }) {
  if (!/^\* \d+ FETCH/i.test(text)) return null;
  const uid = text.match(/\bUID (\d+)/i);
  if (!uid) return null;
  const flags = text.match(/\bFLAGS \(([^)]*)\)/i);
  const date = text.match(/INTERNALDATE "([^"]*)"/i);
  return {
    uid: uid[1],
    is_read: /\\seen/i.test(flags?.[1] || ""),
    internal_date: date?.[1] || "",
    headers: parseHeaders(literals[literals.length - 1] || ""),
  };
}

export async function imapFoldersOn(client) {
  const responses = await client.command('LIST "" "*"');
  return responses.map(parseListResponse).filter(Boolean);
}

export async function listImapFolders(config) {
  return withImap(config, (client) => imapFoldersOn(client));
}

export async function imapInboxOn(client, limit = 30) {
  const selected = await client.command('SELECT "INBOX"');
  const exists = selected
    .map((item) => item.text)
    .find((text) => /^\* \d+ EXISTS/i.test(text));
  const total = exists ? Number(exists.match(/\d+/)[0]) : 0;
  if (!total) return [];

  const start = Math.max(1, total - limit + 1);
  const responses = await client.command(
    `FETCH ${start}:${total} (UID FLAGS INTERNALDATE BODY.PEEK[HEADER.FIELDS (SUBJECT FROM DATE MESSAGE-ID)])`
  );
  return responses.map(parseFetchResponse).filter(Boolean);
}

export async function imapInboxSearchOn(client, query, limit = 50) {
  const phrase = String(query || "").replace(/[\r\n]+/g, " ").trim();
  if (!phrase) return [];
  await client.command('SELECT "INBOX"');
  const found = await client.command(`UID SEARCH TEXT ${quote(phrase)}`);
  const uids = uidsFrom(found).slice(-limit);
  if (!uids.length) return [];
  const responses = await client.command(
    `UID FETCH ${uids.join(",")} (UID FLAGS INTERNALDATE BODY.PEEK[HEADER.FIELDS (SUBJECT FROM DATE MESSAGE-ID)])`
  );
  return responses.map(parseFetchResponse).filter(Boolean);
}

export async function fetchImapInboxMessages(config, limit = 30) {
  return withImap(config, (client) => imapInboxOn(client, limit));
}

export async function imapInboxTotalOn(client) {
  const selected = await client.command('SELECT "INBOX"');
  const exists = selected
    .map((item) => item.text)
    .find((text) => /^\* \d+ EXISTS/i.test(text));
  return exists ? Number(exists.match(/\d+/)[0]) : 0;
}

// The newest `limit` messages whose UID is below `beforeUid`, so each pass
// reaches further back into the inbox.
export async function imapInboxPageOn(client, limit = 40, beforeUid = 0) {
  await client.command('SELECT "INBOX"');
  const found = await client.command("UID SEARCH ALL");
  const uids = uidsFrom(found)
    .map(Number)
    .filter((uid) => Number.isFinite(uid))
    .sort((a, b) => a - b);
  const older = beforeUid ? uids.filter((uid) => uid < beforeUid) : uids;
  const slice = older.slice(-limit);
  if (!slice.length) return [];

  const responses = await client.command(
    `UID FETCH ${slice.join(",")} (UID FLAGS INTERNALDATE BODY.PEEK[HEADER.FIELDS (SUBJECT FROM DATE MESSAGE-ID)])`
  );
  return responses.map(parseFetchResponse).filter(Boolean);
}

export function toImapMessageRecord(message, entry) {
  const headers = message.headers || {};
  const sender = parseSender(headers.from || "");
  const internal = message.internal_date ? new Date(message.internal_date) : null;
  const dated = headers.date ? new Date(headers.date) : null;
  const receivedAt =
    internal && !Number.isNaN(internal.getTime())
      ? internal
      : dated && !Number.isNaN(dated.getTime())
        ? dated
        : new Date();

  return {
    external_id: `${entry.source}:${message.uid}`,
    source: entry.source,
    account_email: entry.account?.email || "",
    message_id: String(headers["message-id"] || "").replace(/[<>]/g, "").trim(),
    subject: decodeMimeWords(headers.subject || "") || "(no subject)",
    from_name: sender.name,
    from_email: sender.email,
    preview: "",
    received_at: receivedAt.toISOString(),
    web_link: "",
    is_read: Boolean(message.is_read),
    importance: "normal",
    needs_reply: false,
    classified: false,
    folder: "Inbox",
    suggested_folder: "",
    summary: "",
    reason: "",
  };
}

export async function ensureImapFolderOn(client, name, known) {
  const existing = (known || []).find(
    (item) => String(item.displayName || item.name || "").toLowerCase() === name.toLowerCase()
  );
  if (existing) return existing.id;

  let createError = null;
  try {
    await client.command(`CREATE ${quote(name)}`);
  } catch (error) {
    createError = error;
  }
  const match = (await imapFoldersOn(client)).find(
    (folder) => folder.name.toLowerCase() === name.toLowerCase()
  );
  if (match) return match.path;
  if (createError) throw createError;
  return name;
}

export async function ensureImapFolder(config, name, known) {
  return withImap(config, (client) => ensureImapFolderOn(client, name, known));
}

export async function deleteImapDraftOn(client, folderPath, messageId) {
  if (!messageId) return;
  await client.command(`SELECT ${quote(folderPath)}`);
  const found = await client.command(
    `UID SEARCH HEADER Message-ID ${quote(`<${messageId}>`)}`
  );
  const uids = uidsFrom(found).filter((uid) => /^\d+$/.test(uid));
  if (!uids.length) return;
  await client.command(`UID STORE ${uids.join(",")} +FLAGS (\\Deleted)`);
  await client.command("EXPUNGE");
}

export async function saveImapDraftOn(
  client,
  raw,
  messageId,
  previousId = "",
  previousFolder = ""
) {
  const folders = await imapFoldersOn(client);
  const draftFolder =
    folders.find((folder) => folder.flags.includes("\\drafts")) ||
    folders.find((folder) => folder.name.toLowerCase() === "drafts");
  const path = draftFolder?.path || (await ensureImapFolderOn(client, "Drafts", folders));
  await client.command(`APPEND ${quote(path)} (\\Draft)`, raw);

  if (previousId) {
    const priorFolder = folders.some((folder) => folder.path === previousFolder)
      ? previousFolder
      : path;
    try {
      await deleteImapDraftOn(client, priorFolder, previousId);
    } catch (error) {
      try {
        await deleteImapDraftOn(client, path, messageId);
      } catch (cleanupError) {
        throw new Error(
          `${error.message} The replacement draft could not be removed: ${cleanupError.message}`
        );
      }
      throw error;
    }
  }

  return { provider_id: messageId, provider_folder: path };
}

export async function moveImapMessageOn(client, uid, targetPath, messageId = "") {
  await client.command('SELECT "INBOX"');
  const copied = await client.command(`UID COPY ${uid} ${quote(targetPath)}`);
  const copyUid = copied
    .map((item) => item.text)
    .map((text) => text.match(/\[COPYUID \d+ \d+ (\d+)\]/i)?.[1])
    .find(Boolean);
  await client.command(`UID STORE ${uid} +FLAGS (\\Deleted)`);
  await client.command("EXPUNGE");
  if (copyUid) return copyUid;
  if (!messageId) return "";
  await client.command(`SELECT ${quote(targetPath)}`);
  const found = await client.command(
    `UID SEARCH HEADER Message-ID ${quote(`<${messageId}>`)}`
  );
  return uidsFrom(found).at(-1) || "";
}

export async function setImapMessageReadStateOn(client, folderPath, uid, messageId, isRead) {
  await client.command(`SELECT ${quote(folderPath || "INBOX")}`);
  let targetUid = String(uid || "");
  if (messageId) {
    const found = await client.command(
      `UID SEARCH HEADER Message-ID ${quote(`<${messageId}>`)}`
    );
    targetUid = uidsFrom(found)[0] || "";
  }
  if (!/^\d+$/.test(targetUid)) {
    throw new Error("The mailbox message identifier is invalid.");
  }
  await client.command(`UID STORE ${targetUid} ${isRead ? "+" : "-"}FLAGS (\\Seen)`);
}

export async function moveImapMessage(config, uid, targetPath, messageId = "") {
  return withImap(config, (client) =>
    moveImapMessageOn(client, uid, targetPath, messageId)
  );
}

// Deleted mail goes into the mailbox's own Trash folder rather than being
// expunged, so one folder holds everything and a message can be put back.
export async function trashImapMessageOn(client, uid) {
  const trash = await ensureImapFolderOn(client, "Trash");
  await moveImapMessageOn(client, uid, trash);
}

export async function trashImapMessage(config, uid) {
  return withImap(config, (client) => trashImapMessageOn(client, uid));
}

export async function restoreImapMessage(config, folderPath, messageId) {
  if (!messageId) throw new Error("The deleted message has no Message-ID for restore.");
  return withImap(config, async (client) => {
    await client.command(`SELECT ${quote(folderPath)}`);
    const found = await client.command(
      `UID SEARCH HEADER Message-ID ${quote(`<${messageId}>`)}`
    );
    const uid = uidsFrom(found)[0];
    if (!uid) throw new Error("Couldn’t find the message in the mailbox’s Trash.");
    await client.command(`UID COPY ${uid} "INBOX"`);
    await client.command(`UID STORE ${uid} +FLAGS (\\Deleted)`);
    await client.command("EXPUNGE");
    await client.command('SELECT "INBOX"');
    const restored = await client.command(
      `UID SEARCH HEADER Message-ID ${quote(`<${messageId}>`)}`
    );
    const restoredUid = uidsFrom(restored)[0];
    if (!restoredUid) throw new Error("The mailbox restored the message but it couldn’t be located in Inbox.");
    return restoredUid;
  });
}

export async function renameImapFolder(config, currentPath, nextName) {
  return withImap(config, async (client) => {
    const responses = await client.command('LIST "" "*"');
    const folders = responses.map(parseListResponse).filter(Boolean);
    const match =
      folders.find((folder) => folder.path === currentPath) ||
      folders.find(
        (folder) => folder.name.toLowerCase() === String(currentPath).toLowerCase()
      );

    const from = match?.path || currentPath;
    const delimiter = match?.delimiter || "/";
    const segments = from.split(delimiter);
    segments[segments.length - 1] = nextName;
    const to = segments.join(delimiter);

    await client.command(`RENAME ${quote(from)} ${quote(to)}`);
    return to;
  });
}

export async function imapAnsweredIds(config, candidates) {
  if (!candidates.length) return [];

  return withImap(config, async (client) => {
    const responses = await client.command('LIST "" "*"');
    const folders = responses.map(parseListResponse).filter(Boolean);
    const sent =
      folders.find((folder) => /\\sent/i.test(folder.flags)) ||
      folders.find((folder) => /^sent( items| messages)?$/i.test(folder.name));
    if (!sent) return [];

    try {
      await client.command(`SELECT ${quote(sent.path)}`);
    } catch {
      return [];
    }

    const answered = [];
    for (const mail of candidates) {
      const messageId = String(mail.message_id || "").trim();
      if (messageId) {
        const found = await client
          .command(`UID SEARCH HEADER In-Reply-To ${quote(`<${messageId}>`)}`)
          .catch(() => []);
        if (uidsFrom(found).length) {
          answered.push(mail.id);
          continue;
        }
      }
      const subject = String(mail.subject || "").trim();
      if (subject) {
        const found = await client
          .command(`UID SEARCH SUBJECT ${quote(`Re: ${subject}`)}`)
          .catch(() => []);
        if (uidsFrom(found).length) answered.push(mail.id);
      }
    }
    return answered;
  });
}