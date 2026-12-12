import { useState } from "react";
import { Check, Lightbulb, X } from "lucide-react";
import { acceptRuleSuggestion, dismissRuleSuggestion } from "@/lib/server-fns";

export default function RuleSuggestions({ suggestions = [], supported = true, onChanged }) {
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");

  const act = async (suggestion, action) => {
    setBusyId(suggestion.id);
    setError("");
    try {
      if (action === "accept") {
        await acceptRuleSuggestion({ data: { id: suggestion.id } });
      } else {
        await dismissRuleSuggestion({ data: { id: suggestion.id } });
      }
      await onChanged();
    } catch (problem) {
      setError(problem?.message || "Couldn’t update this suggestion.");
    } finally {
      setBusyId("");
    }
  };

  return (
    <section className="mt-10">
      <div className="flex items-center gap-2">
        <Lightbulb className="h-4 w-4 text-[#B4512F]" strokeWidth={1.75} />
        <h2 className="font-display text-[24px] leading-none">New rule ideas</h2>
      </div>
      <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
        Triage looks for repeated senders and subject trends in recent mail. Suggestions are
        mailbox-specific and never create a rule until you accept one.
      </p>

      {!supported ? (
        <p className="mt-4 rounded-xl border border-border/70 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
          This IMAP mailbox has no standard native-rules API, so Triage can’t suggest rules for it.
        </p>
      ) : suggestions.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-border px-4 py-4 text-xs leading-relaxed text-muted-foreground">
          No strong trends yet. Repeated senders or subject lines will appear here when there’s
          enough recent mail to make a useful suggestion.
        </p>
      ) : (
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          {suggestions.map((suggestion) => (
            <article key={suggestion.id} className="rounded-2xl border border-border/70 bg-card p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                    {suggestion.kind === "sender" ? "Sender trend" : "Subject trend"}
                  </p>
                  <h3 className="mt-1 truncate text-sm font-medium">{suggestion.label}</h3>
                </div>
                <span className="shrink-0 rounded-full bg-secondary px-2.5 py-1 font-mono text-[10px] text-muted-foreground">
                  {suggestion.confidence}% fit
                </span>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                {suggestion.reason}
              </p>
              <p className="mt-3 text-[11px]">
                Match <span className="font-mono">“{suggestion.matchValue}”</span> →{" "}
                <span className="font-medium">{suggestion.targetFolder || suggestion.suggestedFolder}</span>
                {!suggestion.targetFolder ? " (create if needed)" : ""}
              </p>
              {error && busyId === suggestion.id ? (
                <p role="alert" className="mt-2 text-xs text-destructive">
                  {error}
                </p>
              ) : null}
              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={() => act(suggestion, "accept")}
                  disabled={Boolean(busyId)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-3 py-2 text-[11px] text-background transition-opacity hover:opacity-85 disabled:opacity-50"
                >
                  <Check className="h-3 w-3" strokeWidth={2} />
                  {busyId === suggestion.id ? "Saving" : "Create rule"}
                </button>
                <button
                  type="button"
                  onClick={() => act(suggestion, "dismiss")}
                  disabled={Boolean(busyId)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border/70 px-3 py-2 text-[11px] text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
                >
                  <X className="h-3 w-3" strokeWidth={2} />
                  Not now
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      {error && !busyId ? (
        <p role="alert" className="mt-3 text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </section>
  );
}
