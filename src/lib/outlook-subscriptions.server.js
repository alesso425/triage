import { graphRequest } from "@/lib/outlook.server";
import {
  hashClientState,
  outlookSubscriptionPayload,
  outlookSubscriptionExpiresAt,
} from "@/lib/outlook-notifications";

const RENEW_BEFORE_MS = 24 * 60 * 60 * 1000;

function pageItems(page) {
  return page?.items ?? (Array.isArray(page) ? page : []);
}

function isExpiredSubscriptionError(error) {
  return error?.status === 404 || error?.status === 410;
}

async function deleteRemoteSubscription(accessToken, id, request = graphRequest) {
  try {
    await request(accessToken, `/subscriptions/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  } catch (error) {
    if (!isExpiredSubscriptionError(error)) throw error;
  }
}

export async function ensureOutlookSubscription(
  base44,
  entry,
  notificationUrl,
  now = Date.now(),
  request = graphRequest
) {
  if (entry.provider !== "outlook" || !entry.connection?.accessToken) {
    throw new Error("An active Outlook connection is required for change notifications.");
  }
  const callback = new URL(notificationUrl);
  if (callback.protocol !== "https:") {
    return { enabled: false, reason: "https_required" };
  }
  const destination = `${callback.origin}/api/webhooks/outlook`;
  const subscriptions = base44.asServiceRole.entities.MailWebhookSubscription;
  const page = await subscriptions.filter({ source: entry.source }, { limit: 1 });
  let current = pageItems(page)[0] || null;

  if (current && current.notification_url !== destination) {
    await deleteRemoteSubscription(entry.connection.accessToken, current.subscription_id, request);
    await subscriptions.delete(current.id);
    current = null;
  }

  const expiration = Date.parse(current?.expires_at || "");
  if (current && expiration > now + RENEW_BEFORE_MS) {
    return { enabled: true, expiresAt: current.expires_at, renewed: false };
  }

  if (current && expiration > now) {
    try {
      const renewed = await request(
        entry.connection.accessToken,
        `/subscriptions/${encodeURIComponent(current.subscription_id)}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            expirationDateTime: outlookSubscriptionExpiresAt(now),
          }),
        }
      );
      const expiresAt = renewed?.expirationDateTime || outlookSubscriptionExpiresAt(now);
      await subscriptions.update(current.id, {
        expires_at: expiresAt,
        last_error: "",
      });
      return { enabled: true, expiresAt, renewed: true };
    } catch (error) {
      if (!isExpiredSubscriptionError(error)) throw error;
      await subscriptions.delete(current.id);
      current = null;
    }
  } else if (current) {
    await deleteRemoteSubscription(entry.connection.accessToken, current.subscription_id, request);
    await subscriptions.delete(current.id);
    current = null;
  }

  const randomBytes = crypto.getRandomValues(new Uint8Array(32));
  const clientState = Array.from(randomBytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const payload = outlookSubscriptionPayload(destination, clientState, now);
  const created = await request(entry.connection.accessToken, "/subscriptions", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (!created?.id || !created?.expirationDateTime) {
    throw new Error("Microsoft Graph did not return a valid Outlook subscription.");
  }

  try {
    await subscriptions.create({
      source: entry.source,
      provider: "outlook",
      subscription_id: created.id,
      resource: payload.resource,
      notification_url: destination,
      client_state_hash: await hashClientState(clientState),
      expires_at: created.expirationDateTime,
      enabled: true,
      last_error: "",
    });
  } catch (error) {
    try {
      await deleteRemoteSubscription(entry.connection.accessToken, created.id, request);
    } catch (cleanupError) {
      throw new Error(
        `Couldn’t save the Outlook subscription. Provider cleanup also failed: ${cleanupError.message}`
      );
    }
    throw error;
  }
  return { enabled: true, expiresAt: created.expirationDateTime, renewed: false };
}

export async function removeOutlookSubscription(base44, entry, request = graphRequest) {
  const subscriptions = base44.asServiceRole.entities.MailWebhookSubscription;
  const page = await subscriptions.filter({ source: entry.source }, { limit: 1 });
  const current = pageItems(page)[0];
  if (!current) return { removed: false };
  if (entry.connection?.accessToken) {
    await deleteRemoteSubscription(entry.connection.accessToken, current.subscription_id, request);
  }
  await subscriptions.delete(current.id);
  return { removed: true };
}
