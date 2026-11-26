import { useCallback, useEffect, useState } from "react";
import { ArchiveRestore } from "lucide-react";
import { cn } from "@/lib/utils";
import { getBackfillState, runBackfill } from "@/lib/server-fns";

export default function BackfillCard() {
  const [state, setState] = useState(null);
  const [running, setRunning] = useState(false);
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    const next = await getBackfillState();
    setState(next);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const run = async () => {
    setRunning(true);
    setNote("");
    try {
      const result = await runBackfill();
      setState(result);
      if (result.error) {
        setNote(result.error);
      } else if (result.needsSetup) {
        setNote("Choose your folders in Setup Triage first.");
      } else if (result.complete) {
        setNote(`That’s the whole inbox read · ${result.filed || 0} filed this pass`);
      } else {
        setNote(`${result.scanned || 0} older read · ${result.filed || 0} filed`);
      }
    } catch {
      setNote("That didn’t finish. Try again in a moment.");
    } finally {
      setRunning(false);
    }
  };

  const percent = state?.percent || 0;
  const complete = Boolean(state?.complete);
  const label = state?.label || "your mailbox";

  return (
    <div className="mt-4 rounded-2xl border border-border/70 bg-card px-6 py-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium">Older email backfill</p>
          <p className="mt-1 max-w-md text-[13px] leading-relaxed text-muted-foreground">
            Re-run only looks at the latest 50. This walks further back through the rest of{" "}
            {label}, one batch of 40 at a time: reading each message, sorting it with your folders
            and rules, and moving it out of the inbox once it’s filed. Press it again to go deeper.
          </p>
          <p className="mt-2 font-mono text-[11px] text-muted-foreground">
            {state?.total
              ? `${state.processed || 0} of ~${state.total} read`
              : complete
                ? "Inbox fully read"
                : "Not started"}
            {state?.processed && !complete ? ` · ${percent}% complete` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={run}
          disabled={running || complete}
          className="inline-flex items-center gap-2 rounded-full bg-foreground px-4 py-2.5 text-xs text-background transition-opacity hover:opacity-85 disabled:opacity-50"
        >
          <ArchiveRestore
            className={cn("h-3.5 w-3.5", running && "animate-pulse")}
            strokeWidth={2}
          />
          {running ? "Reading older mail" : complete ? "All caught up" : "Backfill older mail"}
        </button>
      </div>

      <div className="mt-4 flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
          <div
            className="h-full rounded-full bg-[#3F5B4A] transition-[width] duration-700 ease-out"
            style={{ width: `${percent}%` }}
          />
        </div>
        <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{percent}%</span>
      </div>

      {note ? <p className="mt-2 text-xs text-[#3F5B4A]">{note}</p> : null}
    </div>
  );
}