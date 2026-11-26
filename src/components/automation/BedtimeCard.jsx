import { useEffect, useState } from "react";
import { Bell, Moon } from "lucide-react";
import { cn } from "@/lib/utils";
import { getBedtime, saveBedtime } from "@/lib/server-fns";

// Every five minutes from 6:00 PM to 11:55 PM, matching the evening workflow's check.
const SLOTS = [];
for (let minutes = 18 * 60; minutes <= 23 * 60 + 55; minutes += 5) {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  SLOTS.push({
    value: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
    label: `${hour % 12 || 12}:${String(minute).padStart(2, "0")} PM`,
  });
}

function labelFor(value) {
  const [hour, minute] = String(value).split(":").map(Number);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return value;
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

function friendlyDate(value) {
  if (!value) return "";
  const parsed = new Date(`${value}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export default function BedtimeCard() {
  const [enabled, setEnabled] = useState(false);
  const [time, setTime] = useState("21:00");
  const [lastRun, setLastRun] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getBedtime().then((data) => {
      setEnabled(Boolean(data.enabled));
      setTime(data.time || "21:00");
      setLastRun(data.lastRun || "");
    });
  }, []);

  const save = async (next) => {
    setSaving(true);
    try {
      await saveBedtime({ data: { enabled: next.enabled, time: next.time } });
    } finally {
      setSaving(false);
    }
  };

  const flip = () => {
    const next = !enabled;
    setEnabled(next);
    save({ enabled: next, time });
  };

  const changeTime = (event) => {
    const next = event.target.value;
    setTime(next);
    save({ enabled, time: next });
  };

  // A saved time that isn't on the five-minute grid still shows as the chosen one.
  const options = SLOTS.some((slot) => slot.value === time)
    ? SLOTS
    : [{ value: time, label: labelFor(time) }, ...SLOTS];

  return (
    <div className="mt-4 rounded-2xl border border-border/70 bg-card px-6 py-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <Moon className="mt-0.5 h-4 w-4 shrink-0 text-[#5B6B8A]" strokeWidth={1.75} />
          <div>
            <div className="flex items-center gap-3">
              <p className="text-sm font-medium">Bedtime Triage</p>
              <button
                type="button"
                onClick={flip}
                disabled={saving}
                aria-pressed={enabled}
                aria-label="Turn Bedtime Triage on or off"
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
              A second pass in the evening — the same folder check, sync and sorting as the morning
              run — so nothing that arrived during the day is left unfiled.
            </p>
            <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
              <Bell className="mt-0.5 h-3 w-3 shrink-0" strokeWidth={2} />
              <span>
                “Your Bedtime Triage” arrives on your phone when it finishes — once the app is
                installed there with notifications allowed.
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={time}
            onChange={changeTime}
            disabled={saving}
            aria-label="Bedtime Triage time"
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

      {lastRun ? (
        <p className="mt-3 border-t border-border/60 pt-3 text-[11px] text-muted-foreground">
          Last ran {friendlyDate(lastRun)}
        </p>
      ) : null}
    </div>
  );
}