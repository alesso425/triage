import { secrets } from "base44:runtime";
import { getReminderOccurrence } from "@/lib/reminder-schedule";
import { hasAttention, reminderContent } from "@/lib/reminder-content";
import { sendWebPush } from "@/lib/web-push.server";

function pageItems(page) {
  return page?.items ?? (Array.isArray(page) ? page : []);
}

async function attentionCounts(base44, setup) {
  const query = {
    visitor_id: setup.visitor_id,
    source: setup.focused_source || "gmail",
  };
  const [replies, important] = await Promise.all([
    base44.asServiceRole.entities.MailMessage.count({
      ...query,
      needs_reply: true,
    }),
    base44.asServiceRole.entities.MailMessage.count({
      ...query,
      needs_reply: false,
      importance: "high",
      tracking_dismissed: { $ne: true },
    }),
  ]);
  return { replies, important };
}

export async function dispatchDuePushReminders(base44, kind, subject, now = Date.now()) {
  if (kind !== "morning" && kind !== "bedtime") {
    throw new Error("Unsupported Triage reminder type.");
  }
  if (!subject || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(subject)) {
    throw new Error("The workflow admin account must have a valid email for Web Push.");
  }

  const setupPage = await base44.asServiceRole.entities.TriageSetup.filter(
    { setup_complete: true },
    { limit: 5000 }
  );
  const setups = pageItems(setupPage);
  const targets = [];
  let suppressed = 0;
  for (const setup of setups) {
    if (!setup.visitor_id) continue;
    const due = getReminderOccurrence(setup, kind, now);
    if (!due) continue;
    const counts = await attentionCounts(base44, setup);
    if (setup.suppress_empty_reminders && !hasAttention(counts)) {
      suppressed += 1;
      continue;
    }
    const subscriptionPage = await base44.asServiceRole.entities.PushSubscription.filter(
      { visitor_id: setup.visitor_id, enabled: true },
      { limit: 500 }
    );
    const subscriptions = pageItems(subscriptionPage);
    if (subscriptions.length) targets.push({ setup, due, subscriptions, counts });
  }

  if (!targets.length) return { due: 0, sent: 0, expired: 0, failed: 0, suppressed };
  const privateKey = secrets.get("VAPID_PRIVATE_KEY");
  if (!privateKey) throw new Error("The VAPID_PRIVATE_KEY secret is not configured in Base44.");

  const sentField = `${kind}_sent_date`;
  const claimDateField = `${kind}_claim_date`;
  const claimIdField = `${kind}_claim_id`;
  const stats = { due: targets.length, sent: 0, expired: 0, failed: 0, suppressed };
  const failures = [];

  for (const { setup, due, subscriptions, counts } of targets) {
    for (const subscription of subscriptions) {
      const claimId = crypto.randomUUID();
      const claimed = await base44.asServiceRole.entities.PushSubscription.updateMany(
        {
          id: subscription.id,
          visitor_id: setup.visitor_id,
          [sentField]: { $ne: due.date },
          [claimDateField]: { $ne: due.date },
        },
        { $set: { [claimDateField]: due.date, [claimIdField]: claimId } }
      );
      if (claimed.updated !== 1) continue;

      try {
        const result = await sendWebPush(
          subscription,
          reminderContent(kind, due.date, counts),
          {
          privateKey,
          subject: `mailto:${subject}`,
          }
        );
        if (result.status === 404 || result.status === 410) {
          await base44.asServiceRole.entities.PushSubscription.delete(subscription.id);
          stats.expired += 1;
          continue;
        }
        if (!result.ok) throw new Error(`Push service returned HTTP ${result.status}.`);

        const updated = await base44.asServiceRole.entities.PushSubscription.updateMany(
          { id: subscription.id, visitor_id: setup.visitor_id, [claimIdField]: claimId },
          {
            $set: { [sentField]: due.date },
            $unset: { [claimDateField]: "", [claimIdField]: "" },
          }
        );
        if (updated.updated !== 1) {
          throw new Error("Couldn’t record the push delivery.");
        }
        stats.sent += 1;
      } catch (error) {
        await base44.asServiceRole.entities.PushSubscription.updateMany(
          { id: subscription.id, visitor_id: setup.visitor_id, [claimIdField]: claimId },
          { $unset: { [claimDateField]: "", [claimIdField]: "" } }
        );
        stats.failed += 1;
        failures.push(error.message);
      }
    }
  }

  if (failures.length) {
    throw new Error(
      `${stats.failed} push delivery${stats.failed === 1 ? "" : "ies"} failed: ${failures.join("; ")}`
    );
  }
  return stats;
}
