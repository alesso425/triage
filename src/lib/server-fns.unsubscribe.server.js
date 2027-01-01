import { getSourceEntry } from "@/lib/mail-core.server";
import { consumeUsage } from "@/lib/rate-limit.server";
import { unsubscribeFromSender } from "@/lib/unsubscribe.server";
import { visitorClient } from "@/lib/visitor.server";

export const unsubscribeSender = async ({ data, context }) => {
  const base44 = visitorClient(context.getBase44());
  const suggestions = base44.asServiceRole.entities.UnsubscribeSuggestion;
  const suggestion = await suggestions.get(data.id);
  if (suggestion.status === "unsubscribed") {
    return { status: "unsubscribed", message: "You’re already unsubscribed from this sender." };
  }

  const entry = await getSourceEntry(base44, suggestion.source);
  if (!entry) throw new Error("That mailbox isn’t connected any more.");

  await consumeUsage(context.getBase44(), context.visitorId, "unsubscribe");
  const result = await unsubscribeFromSender(base44, entry, suggestion);
  await suggestions.update(suggestion.id, { status: result.status });
  return result;
};

export const dismissUnsubscribeSuggestion = async ({ data, context }) =>
  visitorClient(context.getBase44()).asServiceRole.entities.UnsubscribeSuggestion.update(data.id, {
    status: "dismissed",
  });