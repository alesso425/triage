import { useEffect, useState } from "react";
import { Bell, Sunrise } from "lucide-react";
import { getMorning, saveMorning } from "@/lib/server-fns";
import { labelFor, optionsFor, timeSlots } from "@/lib/time-slots";

// Every five minutes from 4:00 AM to 12:00 PM, matching the morning workflow's check.
const SLOTS = timeSlots(4, 12, 0);

export default function MorningCard({ mailboxLabel }) {
  const [time, setTime] = useState("07:00");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getMorning().then((data) => setTime(data.time || "07:00"));
  }, []);

  const changeTime = async (event) => {
    const next = event.target.value;
    setTime(next);
    setSaving(true);
    try {
      await saveMorning({ data: { time: next } });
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
            <p className="text-sm font-medium">Every morning at {labelFor(time)}</p>
            <p className="mt-1 max-w-md text-[13px] leading-relaxed text-muted-foreground">
              Triage checks which folders exist in {mailboxLabel}, syncs the inbox, and sorts
              everything that arrived overnight.
            </p>
            <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
              <Bell className="mt-0.5 h-3 w-3 shrink-0" strokeWidth={2} />
              <span>
                “Your Daily Triage” arrives on your phone when it finishes — once the app is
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
            aria-label="Daily Triage time"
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