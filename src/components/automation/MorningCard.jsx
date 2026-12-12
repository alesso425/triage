import { useEffect, useState } from "react";
import { Sunrise } from "lucide-react";
import { getMorning, saveMorning } from "@/lib/server-fns";
import { labelFor, optionsFor, timeSlots } from "@/lib/time-slots";

const SLOTS = timeSlots(4, 12, 0);

export default function MorningCard() {
  const [time, setTime] = useState("07:00");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    getMorning()
      .then((data) => setTime(data.time || "07:00"))
      .catch((problem) => setError(problem?.message || "Couldn’t load the reminder time."));
  }, []);

  const changeTime = async (event) => {
    const next = event.target.value;
    setSaving(true);
    setError("");
    try {
      await saveMorning({
        data: {
          time: next,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "America/New_York",
        },
      });
      setTime(next);
    } catch (problem) {
      setError(problem?.message || "Couldn’t save the reminder time.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl border border-border/70 bg-card px-6 py-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <Sunrise className="mt-0.5 h-4 w-4 shrink-0 text-[#B4512F]" strokeWidth={1.75} />
          <div>
            <p className="text-sm font-medium">Daytime reminder</p>
            <p className="mt-1 max-w-md text-[13px] leading-relaxed text-muted-foreground">
              Choose when you’d like your daily Triage check-in.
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
            onChange={changeTime}
            disabled={saving}
            aria-label="Daytime Triage reminder time"
            className="h-10 rounded-xl border border-border/70 bg-card px-3 text-sm text-foreground outline-none focus:border-foreground/40 disabled:opacity-60"
          >
            {optionsFor(SLOTS, time).map((slot) => (
              <option key={slot.value} value={slot.value}>
                {slot.label}
              </option>
            ))}
          </select>
          <span className="font-mono text-[11px] text-muted-foreground">
            {saving ? "Saving" : `Daily at ${labelFor(time)}`}
          </span>
        </div>
      </div>
    </div>
  );
}