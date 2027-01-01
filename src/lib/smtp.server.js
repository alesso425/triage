import { connect } from "node:tls";
import { createReader } from "@/lib/imap.server";
import { resolvePublicAddress } from "@/lib/imap-target";
import { stripCommandLine } from "@/lib/command-safety";

const TIMEOUT_MS = 25000;

// IMAP mailboxes are stored with their incoming server only; most providers
// serve outgoing mail on the matching smtp. host.
function smtpHost(imapHost) {
  const host = String(imapHost || "").toLowerCase();
  return host.startsWith("imap.") ? `smtp.${host.slice(5)}` : host;
}

function expectCode(lines, wanted) {
  const last = lines[lines.length - 1] || "";
  if (!wanted.includes(Number(last.slice(0, 3)))) {
    throw new Error(`The mail server refused the message: ${last.slice(0, 140)}`);
  }
}

async function readResponse(io) {
  const lines = [];
  for (;;) {
    const line = await io.readLine();
    lines.push(line);
    if (/^\d{3} /.test(line)) return lines;
  }
}

export async function sendSmtpMessage(config, envelope) {
  if (!config?.host) throw new Error("This mailbox has no mail server configured.");

  const host = smtpHost(config.host);
  // Same guard as IMAP: the address is checked once and then dialled directly,
  // with SNI pinned to the hostname, so the name can't be repointed later.
  const address = await resolvePublicAddress(host);
  const socket = connect({ host: address, port: 465, servername: host });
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

    expectCode([await io.readLine()], [220]);

    socket.write("EHLO triage.local\r\n");
    expectCode(await readResponse(io), [250]);

    const user = String(config.username || "");
    const password = String(config.password || "");

    socket.write("AUTH LOGIN\r\n");
    const loginPrompt = await readResponse(io);
    if (Number(loginPrompt.at(-1)?.slice(0, 3)) === 334) {
      socket.write(`${btoa(user)}\r\n`);
      expectCode(await readResponse(io), [334]);
      socket.write(`${btoa(password)}\r\n`);
      expectCode(await readResponse(io), [235]);
    } else {
      socket.write(`AUTH PLAIN ${btoa(`\u0000${user}\u0000${password}`)}\r\n`);
      expectCode(await readResponse(io), [235]);
    }

    // An address with a line break would append its own SMTP command.
    socket.write(`MAIL FROM:<${stripCommandLine(envelope.from)}>\r\n`);
    expectCode(await readResponse(io), [250]);

    for (const recipient of envelope.recipients) {
      socket.write(`RCPT TO:<${stripCommandLine(recipient)}>\r\n`);
      expectCode(await readResponse(io), [250, 251]);
    }

    socket.write("DATA\r\n");
    expectCode(await readResponse(io), [354]);

    const body = envelope.raw.replace(/\r\n\./g, "\r\n..");
    socket.write(`${body.endsWith("\r\n") ? body : `${body}\r\n`}.\r\n`);
    expectCode(await readResponse(io), [250]);

    socket.write("QUIT\r\n");
    return { sent: envelope.recipients.length };
  } finally {
    try {
      socket.destroy();
    } catch {
      // already gone
    }
  }
}