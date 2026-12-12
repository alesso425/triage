import { useEffect, useState } from "react";
import { getReminderPreferences, saveReminderPreferences } from "@/lib/server-fns";

export default function ReminderPreferencesCard() {
  const [suppressEmpty, setSuppressEmpty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    getReminderPreferences()
      .then((data) => setSuppressEmpty(data.suppressEmptyReminders))
      .catch((problem) => setError(problem?.message || "Couldn’t load reminder preferences."))
      .finally(() => setLoading(false));
  }, []);

  const change = async (event) => {
    const next = event.target.checked;
    setSaving(true);
    setError("");
    try {
      await saveReminderPreferences({ data: { suppressEmptyReminders: next } });
      setSuppressEmpty(next);
    } catch (problem) {
      setError(problem?.message || "Couldn’t save this preference.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl border border-border/70 bg-card px-6 py-5">
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={suppressEmpty}
          onChange={change}
          disabled={loading || saving}
          className="mt-1 h-4 w-4 accent-[#3F5B4A]"
        />
        <span>
          <span className="block text-sm font-medium">Don’t notify me when nothing needs attention</span>
          <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
            Skip daytime and evening reminders when no reply or important email needs tracking.
          </span>
          {saving ? <span className="mt-2 block text-[11px] text-muted-foreground">Saving…</span> : null}
          {error ? <span role="alert" className="mt-2 block text-xs text-destructive">{error}</span> : null}
        </span>
      </label>
    </div>
  );
}
