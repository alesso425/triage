import { useState } from "react";
import { CALENDAR_PROVIDER_OPTIONS } from "@/lib/calendar-provider";
import { saveCalendarProvider } from "@/lib/server-fns";

export default function CalendarProviderChoice({ value }) {
  const [provider, setProvider] = useState(value || "");
  const [savedProvider, setSavedProvider] = useState(value || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      await saveCalendarProvider({ data: { provider } });
      setSavedProvider(provider);
    } catch (problem) {
      setError(problem?.message || "Couldn’t save your calendar choice.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="mt-12 border-t border-border/60 pt-8">
      <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Calendar</p>
      <h2 className="mt-2 font-display text-[28px] leading-none">Choose a calendar provider</h2>
      <p className="mt-2 max-w-xl text-[13px] leading-relaxed text-muted-foreground">
        Optional. This saves your choice for this visitor only; it won’t connect a calendar or change mailbox access.
      </p>
      <fieldset disabled={saving} className="mt-5">
        <legend className="sr-only">Calendar provider</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {CALENDAR_PROVIDER_OPTIONS.map((option) => (
            <label key={option.value} className={`flex cursor-pointer gap-3 rounded-2xl border p-4 transition-colors ${provider === option.value ? "border-foreground bg-secondary/60" : "border-border/70 hover:bg-secondary/40"}`}>
              <input type="radio" name="calendar-provider" value={option.value} checked={provider === option.value} onChange={() => setProvider(option.value)} className="mt-1 accent-foreground" />
              <span><span className="block text-sm font-medium">{option.label}</span><span className="mt-1 block text-xs text-muted-foreground">{option.description}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <button type="button" onClick={save} disabled={!provider || provider === savedProvider || saving} className="mt-4 inline-flex h-10 items-center justify-center rounded-full bg-foreground px-5 text-sm text-background transition-opacity hover:opacity-85 disabled:opacity-40">
        {saving ? "Saving" : provider === savedProvider ? "Choice saved" : "Save calendar choice"}
      </button>
      {savedProvider === provider && provider ? <p role="status" className="mt-3 text-xs text-muted-foreground">Saved to your visitor setup.</p> : null}
      {error ? <p role="alert" className="mt-3 text-sm text-destructive">{error}</p> : null}
    </section>
  );
}