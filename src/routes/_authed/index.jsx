import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { format } from "date-fns";
import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import StatStrip from "@/components/dashboard/StatStrip";
import ReplyQueue from "@/components/dashboard/ReplyQueue";
import TrackedList from "@/components/dashboard/TrackedList";
import FolderGlance from "@/components/dashboard/FolderGlance";
import ConnectPrompt from "@/components/dashboard/ConnectPrompt";
import SetupPrompt from "@/components/dashboard/SetupPrompt";
import { fileMessage, getDashboard, markHandled, syncInbox } from "@/lib/server-fns";

export const Route = createFileRoute("/_authed/")({
  component: TodayPage,
  head: () => ({ meta: [{ title: "Today — Triage" }] }),
});

const EMPTY = {
  loading: true,
  connected: false,
  mailbox: { label: "Gmail", email: "" },
  replies: [],
  tracked: [],
  folders: [],
  stats: { replies: 0, tracked: 0, filed: 0, total: 0 },
};

function TodayPage() {
  const navigate = useNavigate();
  const [state, setState] = useState(EMPTY);
  const [syncing, setSyncing] = useState(false);
  const [note, setNote] = useState("");
  const today = useMemo(() => new Date(), []);

  const load = useCallback(async () => {
    const data = await getDashboard();
    if (data.setupComplete === false) {
      navigate({ to: "/setup", replace: true });
      return;
    }
    setState({ loading: false, ...data });
  }, [navigate]);

  useEffect(() => {
    load().catch(() => setState((prev) => ({ ...prev, loading: false })));
  }, [load]);

  const sync = async () => {
    setSyncing(true);
    setNote("");
    try {
      const result = await syncInbox();
      if (result.needsSetup) {
        navigate({ to: "/setup", replace: true });
        return;
      }
      await load();
      setNote(
        result.connected
          ? `Read ${result.imported} new · sorted ${result.classified} · filed ${result.filed}`
          : "Gmail isn’t linked yet."
      );
    } catch {
      setNote("Sync didn’t finish. Try again in a moment.");
    } finally {
      setSyncing(false);
    }
  };

  const handleFile = async (id, folder) => {
    setState((prev) => ({
      ...prev,
      replies: prev.replies.map((mail) => (mail.id === id ? { ...mail, folder } : mail)),
    }));
    await fileMessage({ data: { id, folder } });
  };

  const handleHandled = async (id) => {
    setState((prev) => ({
      ...prev,
      replies: prev.replies.filter((mail) => mail.id !== id),
      stats: { ...prev.stats, replies: Math.max(prev.stats.replies - 1, 0) },
    }));
    await markHandled({ data: { id } });
  };

  const { replies, tracked, folders, stats, connected, loading, mailbox } = state;
  const isEmpty = stats.total === 0;

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
            {format(today, "EEEE d MMMM")}
          </p>
          <h1 className="mt-3 font-display text-[42px] leading-[1.02] tracking-tight md:text-[56px]">
            Your {mailbox.label}, sorted.
          </h1>
        </div>
        <button
          type="button"
          onClick={sync}
          disabled={syncing}
          className="inline-flex items-center gap-2 rounded-full bg-foreground px-4 py-2.5 text-xs text-background transition-opacity hover:opacity-85 disabled:opacity-50"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", syncing && "animate-spin")} strokeWidth={2} />
          {syncing ? "Reading inbox" : "Sync inbox"}
        </button>
      </div>

      <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
        {connected
          ? `${stats.replies} messages want an answer, ${stats.tracked} need watching. Everything else is already in its folder.`
          : `Link ${mailbox.label} and Triage will read your inbox, decide what needs you and file the rest.`}
      </p>
      {note ? <p className="mt-3 text-xs text-[#3F5B4A]">{note}</p> : null}

      {!connected && !loading ? <ConnectPrompt label={mailbox.label} /> : null}
      {state.missingAccounts?.length ? <SetupPrompt accounts={state.missingAccounts} /> : null}

      <StatStrip
        items={[
          { label: "Need your reply", value: stats.replies, note: "Answered one by one" },
          { label: "Worth tracking", value: stats.tracked, note: "No reply needed" },
          { label: "Already filed", value: stats.filed, note: "Into matching folders" },
        ]}
      />

      {isEmpty ? (
        <div className="mt-10 rounded-2xl border border-dashed border-border px-6 py-14 text-center">
          <p className="font-display text-2xl">
            {connected ? "No mail read yet." : "Your mailbox isn’t linked."}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {connected
              ? "Press Sync inbox to pull your most recent messages."
              : `Approve the ${mailbox.label} connection when you’re ready, then sync — nothing is read until then.`}
          </p>
        </div>
      ) : (
        <div className="mt-12 grid gap-12 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
          <section>
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-[26px] leading-none">Needs your reply</h2>
              <span className="font-mono text-[11px] text-muted-foreground">
                {replies.length} shown
              </span>
            </div>
            <ReplyQueue items={replies} onFile={handleFile} onHandled={handleHandled} />
          </section>

          <div className="space-y-10">
            <TrackedList items={tracked} />
            <FolderGlance folders={folders} />
          </div>
        </div>
      )}
    </div>
  );
}