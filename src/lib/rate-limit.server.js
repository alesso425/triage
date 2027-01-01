// A bounded budget for the actions that cost the app money or reach the
// network: one visitor cannot spend the app's AI credits or send mail without
// limit, and neither can the app as a whole.
const WINDOW_MS = 60 * 60 * 1000;

export const USAGE_LIMITS = {
  calendar_extraction: { perVisitor: 20, perApp: 400 },
  mail_send: { perVisitor: 40, perApp: 1200 },
  imap_connect: { perVisitor: 10, perApp: 200 },
  mail_sync: { perVisitor: 120, perApp: 2000 },
  unsubscribe: { perVisitor: 20, perApp: 400 },
};

const STORED_PREFIX = "user:anonymous:";

export function storedVisitorId(visitorId) {
  if (typeof visitorId !== "string" || !visitorId) return "";
  return visitorId.startsWith(STORED_PREFIX) ? visitorId : `${STORED_PREFIX}${visitorId}`;
}

// Records the action and throws once either budget is spent. Call it before the
// work, never after, so a refused request costs nothing.
export async function consumeUsage(base44, visitorId, kind) {
  const limit = USAGE_LIMITS[kind];
  if (!limit) throw new Error(`Unknown usage kind: ${kind}`);

  const stored = storedVisitorId(visitorId);
  if (!stored) throw new Error("A visitor identity is required.");

  const since = new Date(Date.now() - WINDOW_MS).toISOString();
  const events = base44.asServiceRole.entities.UsageEvent;
  const [mine, everyone] = await Promise.all([
    events.count({ visitor_id: stored, kind, created_date: { $gte: since } }),
    events.count({ kind, created_date: { $gte: since } }),
  ]);

  if (mine >= limit.perVisitor || everyone >= limit.perApp) {
    throw new Error("That’s a lot of requests in a short time. Please try again in an hour.");
  }

  await events.create({ visitor_id: stored, kind });
}