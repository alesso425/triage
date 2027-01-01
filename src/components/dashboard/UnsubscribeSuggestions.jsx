import { useState } from "react";
import { Loader2, MailX, X } from "lucide-react";
import { dismissUnsubscribeSuggestion, unsubscribeSender } from "@/lib/server-fns";

export default function UnsubscribeSuggestions({ items = [], onChanged }) {
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const act = async (suggestion, action) => {
    setBusyId(suggestion.id);
    setError("");
    setNotice("");
    try {
      if (action === "unsubscribe") {
        const result = await unsubscribeSender({ data: { id: suggestion.id } });
        setNotice(result?.message || "");
      } else {
        await dismissUnsubscribeSuggestion({ data: { id: suggestion.id } });
      }
      await onChanged();
    } catch (problem) {
      setError(problem?.message || "Couldn’t unsubscribe from this sender.");
    } finally {
      setBusyId("");
    }
  };

  if (!items.length && !notice) return null;

  return (
    <section className="mt-10">
      <div className="flex items-center gap-2">
        <MailX className="h-4 w-4 text-[#B4512F]" strokeWidth={1.75} />
        <h2 className="font-display text-[24px] leading-none">Worth unsubscribing</h2>
      </div>
      <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
        Senders whose mail keeps arriving without needing an answer. Triage uses the sender’s own
        unsubscribe mechanism, so nothing is claimed until they confirm it.
      </p>

      {notice ? (
        <p role="status" className="mt-4 rounded-xl border border-border/70 bg-card px-4 py-3 text-xs">
          {notice}
        </p>
      ) : null}

      {items.length ? (
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          {items.map((suggestion) => (
            <article key={suggestion.id} className="rounded-2xl border border-border/70 bg-card p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-medium">
                    {suggestion.sender_name || suggestion.sender_email}
                  </h3>
                  <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
                    {suggestion.sender_email}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-secondary px-2.5 py-1 font-mono text-[10px] text-muted-foreground">
                  {suggestion.message_count} sent
                </span>
              </div>
              {suggestion.sample_subject ? (
                <p className="mt-3 truncate text-[12px] text-foreground/80">
                  “{suggestion.sample_subject}”
                </p>
              ) : null}
              {suggestion.reason ? (
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  {suggestion.reason}
                </p>
              ) : null}
              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={() => act(suggestion, "unsubscribe")}
                  disabled={Boolean(busyId)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-3 py-2 text-[11px] text-background transition-opacity hover:opacity-85 disabled:opacity-50"
                >
                  {busyId === suggestion.id ? (
                    <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />
                  ) : (
                    <MailX className="h-3 w-3" strokeWidth={2} />
                  )}
                  {busyId === suggestion.id ? "Unsubscribing" : "Unsubscribe"}
                </button>
                <button
                  type="button"
                  onClick={() => act(suggestion, "dismiss")}
                  disabled={Boolean(busyId)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border/70 px-3 py-2 text-[11px] text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
                >
                  <X className="h-3 w-3" strokeWidth={2} />
                  Keep it
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="mt-3 text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </section>
  );
}