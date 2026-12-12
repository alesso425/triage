import { createFileRoute } from "@tanstack/react-router";
import { waitUntil } from "cloudflare:workers";
import { runSync } from "@/lib/mail-core.server";
import {
  matchesClientState,
  parseOutlookNotifications,
} from "@/lib/outlook-notifications";
import { visitorClientForStoredId } from "@/lib/visitor.server";

const MAX_BODY_BYTES = 64 * 1024;
const MAX_VALIDATION_TOKEN_LENGTH = 4096;

async function readBoundedBody(request) {
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) {
    throw Object.assign(new Error("Webhook body is too large."), { status: 413 });
  }
  if (!request.body) return "";

  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      throw Object.assign(new Error("Webhook body is too large."), { status: 413 });
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

async function processSubscription(base44, record, appOrigin) {
  const scoped = visitorClientForStoredId(base44, record.visitor_id);
  const subscriptions = scoped.asServiceRole.entities.MailWebhookSubscription;
  try {
    const result = await runSync(
      scoped,
      appOrigin,
      record.source,
      appOrigin
    );
    const sourceErrors = (result.errors || [])
      .filter((item) => item.source === record.source)
      .map((item) => item.error);
    await subscriptions.update(record.id, {
      last_error: sourceErrors.join("; ").slice(0, 1000),
    });
  } catch (error) {
    await subscriptions.update(record.id, {
      last_error: String(error?.message || "Outlook event sync failed.").slice(0, 1000),
    });
  }
}

async function handleOutlookWebhook({ request, context }) {
  const url = new URL(request.url);
  const validationToken = url.searchParams.get("validationToken");
  if (validationToken !== null) {
    if (!validationToken || validationToken.length > MAX_VALIDATION_TOKEN_LENGTH) {
      return new Response("Invalid validation token.", { status: 400 });
    }
    return new Response(validationToken, {
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  let payload;
  try {
    const body = await readBoundedBody(request);
    payload = JSON.parse(body);
  } catch (error) {
    return Response.json(
      { error: error?.status === 413 ? error.message : "Invalid webhook payload." },
      { status: error?.status === 413 ? 413 : 400 }
    );
  }

  const notifications = parseOutlookNotifications(payload);
  if (!notifications.length) return new Response(null, { status: 202 });

  let base44;
  let matches;
  try {
    base44 = context.getBase44();
    const subscriptionIds = [...new Set(notifications.map((item) => item.subscriptionId))];
    const page = await base44.asServiceRole.entities.MailWebhookSubscription.filter(
      { subscription_id: { $in: subscriptionIds }, enabled: true },
      { limit: 100 }
    );
    matches = page?.items ?? (Array.isArray(page) ? page : []);
  } catch {
    return Response.json({ error: "Could not verify mailbox notifications." }, { status: 503 });
  }

  const notificationsById = new Map(
    notifications.map((item) => [item.subscriptionId, item.clientState])
  );
  const verified = [];
  for (const record of matches) {
    const clientState = notificationsById.get(record.subscription_id);
    if (clientState && (await matchesClientState(clientState, record.client_state_hash))) {
      verified.push(record);
    }
  }
  if (!verified.length) return new Response(null, { status: 202 });

  const eventTime = new Date().toISOString();
  try {
    await Promise.all(
      verified.map((record) =>
        visitorClientForStoredId(base44, record.visitor_id)
          .asServiceRole.entities.MailWebhookSubscription.update(record.id, {
            last_event_at: eventTime,
            pending_event_at: eventTime,
          })
      )
    );
  } catch {
    return Response.json({ error: "Could not queue mailbox notifications." }, { status: 503 });
  }

  waitUntil(
    Promise.all(verified.map((record) => processSubscription(base44, record, url.origin)))
  );
  return new Response(null, { status: 202 });
}

export const Route = createFileRoute("/api/webhooks/outlook")({
  server: {
    handlers: {
      POST: handleOutlookWebhook,
    },
  },
});
