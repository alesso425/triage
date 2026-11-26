import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Bell, RefreshCw, Sunrise } from "lucide-react";
import { cn } from "@/lib/utils";
import BedtimeCard from "@/components/automation/BedtimeCard";
import { getFolders, rerunAutomation } from "@/lib/server-fns";

export const Route = createFileRoute("/_authed/automation")({
  component: AutomationPage,
  head: () => ({ meta: [{ title: "Automation — Triage" }] }),
});

function AutomationPage() {
  const [mailbox, setMailbox] = useState({ label: "Mailbox", email: "" });
  const [folderCount, setFolderCount] = useState(0);
  const [ruleCount, setRuleCount] = useState(0);
  const [running, setRunning] = useState(false);
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    const data = await getFolders();
    setMailbox(data.mailbox || { label: "Mailbox", email: "" });
    setFolderCount(data.folders?.length || 0);
    setRuleCount((data.rules || []).filter((rule) => rule.enabled).length);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const run = async () => {
    setRunning(true);
    setNote("");
    try {
      const result = await rerunAutomation();
      if (result.error) {
        setNote(result.error);
      } else if (result.needsSetup) {
        setNote("Choose your folders in Setup Triage first.");
      } else {
        const checked = (result.repaired || 0) + (result.created || 0);
        const parts = [`${result.imported || 0} new`];
        if (checked) parts.push(`${checked} folder${checked === 1 ? "" : "s"} checked`);
        parts.push(`${result.scanned || 0} re-read`, `${result.filed || 0} filed`);
        setNote(parts.join(" · "));
        await load();
      }
    } catch {
      setNote("That didn’t finish. Try again in a moment.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="font-display text-[42px] leading-none tracking-tight md:text-[52px]">
        Automation
      </h1>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
        One pass reads the folders and rules of the mailbox in focus, syncs its inbox connection and
        files whatever is new. It runs itself every morning, and you can run it whenever you like.
      </p>

      <div className="mt-8 flex items-start gap-4 rounded-2xl border border-border/70 bg-card px-6 py-5">
        <Sunrise className="mt-0.5 h-4 w-4 shrink-0 text-[#B4512F]" strokeWidth={1.75} />
        <div>
          <p className="text-sm font-medium">Every morning at 7:00</p>
          <p className="mt-1 max-w-md text-[13px] leading-relaxed text-muted-foreground">
            Triage checks which folders exist in {mailbox.label}, syncs the inbox, and sorts
            everything that arrived overnight.
          </p>
          <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
            <Bell className="mt-0.5 h-3 w-3 shrink-0" strokeWidth={2} />
            <span>
              “Your Daily Triage” arrives on your phone when it finishes — once the app is installed
              there with notifications allowed.
            </span>
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border/70 bg-card px-6 py-5">
        <div>
          <p className="text-sm font-medium">Re-run the automation</p>
          <p className="mt-1 max-w-md text-[13px] leading-relaxed text-muted-foreground">
            The same pass, right now: re-checks the folders and rules in {mailbox.label}, syncs the
            inbox connection for new mail, then sorts the whole account again.
          </p>
          <p className="mt-2 font-mono text-[11px] text-muted-foreground">
            {folderCount} folders · {ruleCount} active rules
            {mailbox.email ? ` · ${mailbox.email}` : ""}
          </p>
          {note ? <p className="mt-2 text-xs text-[#3F5B4A]">{note}</p> : null}
        </div>
        <button
          type="button"
          onClick={run}
          disabled={running}
          className="inline-flex items-center gap-2 rounded-full bg-foreground px-4 py-2.5 text-xs text-background transition-opacity hover:opacity-85 disabled:opacity-50"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", running && "animate-spin")} strokeWidth={2} />
          {running ? "Re-running" : "Re-run automation"}
        </button>
      </div>

      <BedtimeCard />
    </div>
  );
}