import { useEffect, useState } from "react";
import { Moon } from "lucide-react";
import { cn } from "@/lib/utils";
import { getBedtime, saveBedtime } from "@/lib/server-fns";
import { labelFor, optionsFor, timeSlots } from "@/lib/time-slots";

const SLOTS = timeSlots(18, 23);

export default function BedtimeCard() {
  const [enabled, setEnabled] = useState(false);
  const [time, setTime] = useState("21:00");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    getBedtime()
      .then((data) => {
        setEnabled(Boolean(data.enabled));
        setTime(data.time || "21:00");
      })
      .catch((problem) => setError(problem?.message || "Couldn’t load the evening reminder."));
  }, []);

  const save = async (next) => {
    setSaving(true);
    setError("");
    try {
      await saveBedtime({
        data: {
          ...next,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "America/New_York",
        },
      });
      setEnabled(next.enabled);
      setTime(next.time);
    } catch (problem) {
      setError(problem?.message || "Couldn’t save the evening reminder.");
    } finally {
      setSaving(false);
    }
  };

  const options = optionsFor(SLOTS, time);

  return (
    <div className="rounded-2xl border border-border/70 bg-card px-6 py-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <Moon className="mt-0.5 h-4 w-4 shrink-0 text-[#5B6B8A]" strokeWidth={1.75} />
          <div>
            <div className="flex items-center gap-3">
              <p className="text-sm font-medium">Evening reminder</p>
              <button
                type="button"
                onClick={() => save({ enabled: !enabled, time })}
                disabled={saving}
                aria-pressed={enabled}
                aria-label="Turn the evening reminder on or off"
                className={cn(
                  "relative h-5 w-9 shrink-0 rounded-full transition-colors duration-200",
                  enabled ? "bg-[#3F5B4A]" : "bg-border"
                )}
              >
                <span
                  className={cn(
                    "absolute top-0.5 h-4 w-4 rounded-full bg-card shadow-sm transition-transform duration-200",
                    enabled ? "translate-x-4" : "translate-x-0.5"
                  )}
                />
              </button>
            </div>
            <p className="mt-1 max-w-md text-[13px] leading-relaxed text-muted-foreground">
              Optionally set an evening check-in before bed.
            </p>
            {error ? (
              <p role="alert" className="mt-2 text-xs text-destructive">
                {error}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={time}
            onChange={(event) => save({ enabled, time: event.target.value })}
            disabled={saving}
            aria-label="Evening reminder time"
            className="h-10 rounded-xl border border-border/70 bg-card px-3 text-sm text-foreground outline-none focus:border-foreground/40 disabled:opacity-60"
          >
            {options.map((slot) => (
              <option key={slot.value} value={slot.value}>
                {slot.label}
              </option>
            ))}
          </select>
          <span className="font-mono text-[11px] text-muted-foreground">
            {saving
              ? "Saving"
              : enabled
                ? `Nightly at ${labelFor(time)}`
                : "Off"}
          </span>
        </div>
      </div>

    </div>
  );
}