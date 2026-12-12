export const OUTLOOK_NOTIFICATION_RESOURCE = "me/messages";

const SUBSCRIPTION_LIFETIME_MS = 48 * 60 * 60 * 1000;

export function outlookSubscriptionExpiresAt(now = Date.now()) {
  return new Date(now + SUBSCRIPTION_LIFETIME_MS).toISOString();
}

export function outlookSubscriptionPayload(notificationUrl, clientState, now = Date.now()) {
  return {
    changeType: "created",
    notificationUrl,
    resource: OUTLOOK_NOTIFICATION_RESOURCE,
    expirationDateTime: outlookSubscriptionExpiresAt(now),
    clientState,
  };
}

export function parseOutlookNotifications(payload) {
  if (!Array.isArray(payload?.value) || payload.value.length > 100) return [];
  return payload.value
    .filter(
      (item) =>
        item?.changeType === "created" &&
        typeof item.subscriptionId === "string" &&
        item.subscriptionId.length > 0 &&
        item.subscriptionId.length <= 256 &&
        typeof item.clientState === "string" &&
        item.clientState.length > 0 &&
        item.clientState.length <= 128
    )
    .map(({ subscriptionId, clientState }) => ({ subscriptionId, clientState }));
}

function hex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function hashClientState(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return hex(new Uint8Array(digest));
}

export async function matchesClientState(value, expectedHash) {
  if (typeof value !== "string" || typeof expectedHash !== "string" || expectedHash.length !== 64) {
    return false;
  }
  const actualHash = await hashClientState(value);
  let difference = 0;
  for (let index = 0; index < expectedHash.length; index += 1) {
    difference |= actualHash.charCodeAt(index) ^ expectedHash.charCodeAt(index);
  }
  return difference === 0;
}
