import { gmailRequest } from "@/lib/gmail.server";
import { graphRequest } from "@/lib/outlook.server";
import { quote, withImap } from "@/lib/imap.server";
import { parseMimeMessage } from "@/lib/mime.server";
import { deliverNewMessage } from "@/lib/reply.server";
import { resolvePublicAddress } from "@/lib/imap-target";

// Candidates are re-derived once a week per mailbox: the analysis costs an AI
// call, and a sender's behaviour doesn't change faster than that.
const CHECK_EVERY_MS = 7 * 24 * 60 * 60 * 1000;
const REVIEW_DAYS = 60;
const REVIEW_LIMIT = 200;
const MAX_SUGGESTIONS = 6;

const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    senders: {
      type: "array",
      items: {
        type: "object",
        properties: {
          email: { type: "string" },
          unsubscribe: { type: "boolean" },
          reason: { type: "string" },
        },
        required: ["email", "unsubscribe", "reason"],
      },
    },
  },
  required: ["senders"],
};

function pageItems(page) {
  return page?.items ?? (Array.isArray(page) ? page : []);
}

function gmailId(record) {
  return String(record.external_id || "").replace(/^gmail:/, "");
}

function domainOf(value) {
  const at = String(value || "").lastIndexOf("@");
  return at === -1 ? "" : String(value).slice(at + 1).trim().toLowerCase();
}

function sameDomain(a, b) {
  if (!a || !b) return false;
  return a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`);
}

function buildPrompt(senders) {
  return `You are reviewing the senders in one person's mailbox from the last two months.

For each sender, decide whether this person would be better off unsubscribing from it.

Suggest a sender only when it sends recurring bulk mail: marketing, retail promotions, newsletters, digests, or automated product notifications nobody reads.
Never suggest a person, a colleague, a client, a bank, a bill, an invoice, a receipt for something actually bought, a security or sign-in alert, or anything that looks like it needs an answer.
When the mail looks useful, or you are unsure, leave that sender out.
Reply with JSON only: every sender you would suggest, and nothing else. reason: max 8 words, plain language.

Senders:
${JSON.stringify(senders)}`;
}

// Only senders of repeated bulk-looking mail, never anyone who is waiting on an
// answer or whose mail Triage already called important.
function summarizeSenders(messages) {
  const bySender = new Map();
  for (const mail of messages) {
    const email = String(mail.from_email || "").trim().toLowerCase();
    if (!email.includes("@")) continue;
    const entry = bySender.get(email) || {
      email,
      name: String(mail.from_name || email).slice(0, 120),
      messages: 0,
      sample_subject: String(mail.subject || "").slice(0, 120),
      waiting: false,
    };
    entry.messages += 1;
    if (mail.needs_reply || mail.importance === "high") entry.waiting = true;
    bySender.set(email, entry);
  }

  return [...bySender.values()]
    .filter((entry) => entry.messages >= 2 && !entry.waiting)
    .sort((a, b) => b.messages - a.messages)
    .slice(0, 25);
}

async function markChecked(base44, setup) {
  if (!setup?.id) return;
  await base44.asServiceRole.entities.TriageSetup.update(setup.id, {
    unsubscribe_checked_at: new Date().toISOString(),
  });
}

async function refreshSuggestions(base44, source, setup) {
  const since = new Date(Date.now() - REVIEW_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const messages = pageItems(
    await base44.asServiceRole.entities.MailMessage.filter(
      { source, received_at: { $gte: since } },
      { sort: "-received_at", limit: REVIEW_LIMIT }
    )
  );
  const senders = summarizeSenders(messages);
  if (!senders.length) {
    await markChecked(base44, setup);
    return [];
  }

  let verdicts;
  try {
    const response = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt: buildPrompt(senders),
      response_json_schema: RESPONSE_SCHEMA,
    });
    verdicts = Array.isArray(response?.senders) ? response.senders : [];
  } catch {
    // An AI hiccup leaves the rest of Today working; the check is retried on a
    // later visit because nothing is marked as checked.
    return [];
  }

  const reasons = new Map(
    verdicts
      .filter((verdict) => verdict?.unsubscribe && verdict?.email)
      .map((verdict) => [
        String(verdict.email).trim().toLowerCase(),
        String(verdict.reason || "").slice(0, 120),
      ])
  );
  const picked = senders.filter((sender) => reasons.has(sender.email)).slice(0, MAX_SUGGESTIONS);
  if (!picked.length) {
    await markChecked(base44, setup);
    return [];
  }

  await base44.asServiceRole.entities.UnsubscribeSuggestion.deleteMany({
    source,
    status: "suggested",
  });
  const created = await base44.asServiceRole.entities.UnsubscribeSuggestion.bulkCreate(
    picked.map((sender) => ({
      source,
      sender_email: sender.email,
      sender_name: sender.name,
      message_count: sender.messages,
      sample_subject: sender.sample_subject,
      reason: reasons.get(sender.email) || "",
      status: "suggested",
    }))
  );
  await markChecked(base44, setup);
  return pageItems(created).slice(0, MAX_SUGGESTIONS);
}

// Senders this visitor is likely to want out of, grounded in their own mail.
export async function getUnsubscribeSuggestions(base44, source, setup) {
  if (!source) return [];
  const stored = pageItems(
    await base44.asServiceRole.entities.UnsubscribeSuggestion.filter(
      { source, status: "suggested" },
      { sort: "-message_count", limit: 20 }
    )
  );
  if (stored.length) return stored.slice(0, MAX_SUGGESTIONS);

  const checkedAt = setup?.unsubscribe_checked_at
    ? Date.parse(setup.unsubscribe_checked_at)
    : 0;
  if (Number.isFinite(checkedAt) && checkedAt && Date.now() - checkedAt < CHECK_EVERY_MS) {
    return [];
  }

  return refreshSuggestions(base44, source, setup);
}

function headerValue(headers, name) {
  const found = (headers ?? []).find(
    (header) => String(header?.name || "").toLowerCase() === name.toLowerCase()
  );
  return found?.value || "";
}

async function gmailUnsubscribeHeaders(entry, record) {
  const message = await gmailRequest(
    entry.connection.accessToken,
    `/messages/${gmailId(record)}?format=metadata&metadataHeaders=List-Unsubscribe&metadataHeaders=List-Unsubscribe-Post`
  );
  const headers = message?.payload?.headers ?? [];
  return {
    listUnsubscribe: headerValue(headers, "List-Unsubscribe"),
    listUnsubscribePost: headerValue(headers, "List-Unsubscribe-Post"),
  };
}

async function outlookUnsubscribeHeaders(entry, record) {
  const message = await graphRequest(
    entry.connection.accessToken,
    `/me/messages/${encodeURIComponent(record.external_id)}?$select=internetMessageHeaders`
  ).catch(() => null);
  const headers = message?.internetMessageHeaders ?? [];
  return {
    listUnsubscribe: headerValue(headers, "List-Unsubscribe"),
    listUnsubscribePost: headerValue(headers, "List-Unsubscribe-Post"),
  };
}

async function imapUnsubscribeHeaders(entry, record) {
  const uid = String(record.external_id || "").split(":").pop();
  if (!uid) return { listUnsubscribe: "", listUnsubscribePost: "" };
  const folder = record.folder && record.folder !== "Inbox" ? record.folder : "INBOX";

  const raw = await withImap(entry.config, async (client) => {
    await client.command(`SELECT ${quote(folder)}`).catch(() => client.command('SELECT "INBOX"'));
    const responses = await client
      .command(
        `UID FETCH ${uid} (BODY.PEEK[HEADER.FIELDS (LIST-UNSUBSCRIBE LIST-UNSUBSCRIBE-POST)])`
      )
      .catch(() => []);
    return responses.find((item) => item.literals?.length)?.literals[0] || "";
  });

  const headers = parseMimeMessage(raw).headers || {};
  return {
    listUnsubscribe: headers["list-unsubscribe"] || "",
    listUnsubscribePost: headers["list-unsubscribe-post"] || "",
  };
}

async function unsubscribeHeaders(entry, record) {
  if (entry.provider === "gmail") return gmailUnsubscribeHeaders(entry, record);
  if (entry.provider === "outlook") return outlookUnsubscribeHeaders(entry, record);
  return imapUnsubscribeHeaders(entry, record);
}

// RFC 2369 puts the targets in angle brackets; a bare value is tolerated too.
function unsubscribeTargets(value) {
  const bracketed = String(value || "").match(/<[^>]+>/g);
  const list = bracketed
    ? bracketed.map((item) => item.slice(1, -1).trim())
    : String(value || "")
        .split(",")
        .map((item) => item.trim());
  return list.filter(Boolean).slice(0, 5);
}

// RFC 8058: an opt-out the sender performs itself, so a 2xx is a real
// unsubscribe. The address is checked before the call so a crafted header
// can't point the request at the app's own network, and redirects are refused.
async function postOneClick(url) {
  const target = new URL(url);
  if (target.protocol !== "https:") {
    throw new Error("This sender only offers an insecure unsubscribe link.");
  }
  await resolvePublicAddress(target.hostname).catch(() => {
    throw new Error("This sender’s unsubscribe address isn’t reachable from Triage.");
  });

  let response;
  try {
    response = await fetch(target.toString(), {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "List-Unsubscribe=One-Click",
    });
  } catch {
    throw new Error("Couldn’t reach this sender’s unsubscribe service.");
  }
  if (!response.ok) {
    throw new Error(`This sender’s unsubscribe service answered ${response.status}.`);
  }
}

export async function unsubscribeFromSender(base44, entry, suggestion) {
  const page = await base44.asServiceRole.entities.MailMessage.filter(
    { source: entry.source, from_email: suggestion.sender_email },
    { sort: "-received_at", limit: 1 }
  );
  const record = pageItems(page)[0];
  if (!record) {
    throw new Error("No recent message from this sender is in this mailbox any more.");
  }

  const headers = await unsubscribeHeaders(entry, record);
  const targets = unsubscribeTargets(headers.listUnsubscribe);
  const oneClick = /list-unsubscribe\s*=\s*one-click/i.test(headers.listUnsubscribePost || "");
  const httpsTarget = targets.find((target) => /^https:\/\//i.test(target));
  const mailtoTarget = targets.find((target) => /^mailto:/i.test(target));

  if (oneClick && httpsTarget) {
    await postOneClick(httpsTarget);
    return {
      status: "unsubscribed",
      message: `Unsubscribed from ${suggestion.sender_name || suggestion.sender_email}.`,
    };
  }

  if (mailtoTarget) {
    const address = decodeURIComponent(mailtoTarget.slice("mailto:".length).split("?")[0]).trim();
    // The opt-out address must belong to the sender: an incoming email must
    // never be able to mail a third party from this mailbox.
    if (!address.includes("@") || !sameDomain(domainOf(address), domainOf(suggestion.sender_email))) {
      throw new Error("This sender’s unsubscribe address doesn’t match their own domain.");
    }
    await deliverNewMessage(base44, entry, {
      to: address,
      subject: "unsubscribe",
      body: "Please remove this address from your mailing list.",
    });
    return {
      status: "requested",
      message: `Sent an unsubscribe request to ${suggestion.sender_name || suggestion.sender_email}.`,
    };
  }

  throw new Error(
    "This sender doesn’t offer an automatic unsubscribe. Open one of their emails and use the link at the bottom."
  );
}