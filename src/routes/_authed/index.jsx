import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { format } from "date-fns";
import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import StatBanner from "@/components/dashboard/StatBanner";
import ReplyQueue from "@/components/dashboard/ReplyQueue";
import TrackedList from "@/components/dashboard/TrackedList";
import FolderGlance from "@/components/dashboard/FolderGlance";
import ConnectPrompt from "@/components/dashboard/ConnectPrompt";
import SetupPrompt from "@/components/dashboard/SetupPrompt";
import MessageDialog from "@/components/inbox/MessageDialog";
import ReplyDialog from "@/components/inbox/ReplyDialog";
import {
  deleteMessage,
  dismissTracking,
  fileMessage,
  getDashboard,
  markHandled,
  rerunAutomation,
} from "@/lib/server-fns";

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
  folderOptions: [],
  stats: { replies: 0, tracked: 0, filed: 0, total: 0 },
};

function TodayPage() {
  const navigate = useNavigate();
  const [state, setState] = useState(EMPTY);
  const [syncing, setSyncing] = useState(false);
  const [note, setNote] = useState("");
  const [openId, setOpenId] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [detailMail, setDetailMail] = useState(null);
  const [replyMail, setReplyMail] = useState(null);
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

  // The same pass the Automation tab runs: refresh folders, sync the mailbox and
  // re-sort the latest 50 messages.
  const sync = async () => {
    setSyncing(true);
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
      setNote("Sync didn’t finish. Try again in a moment.");
    } finally {
      setSyncing(false);
    }
  };

  const move = async (mail, folder) => {
    setBusyId(mail.id);
    try {
      await fileMessage({ data: { id: mail.id, folder } });
      await load();
      setOpenId(null);
    } finally {
      setBusyId(null);
    }
  };

  const handled = async (mail) => {
    setBusyId(mail.id);
    try {
      await markHandled({ data: { id: mail.id } });
      await load();
      setOpenId(null);
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (mail) => {
    setBusyId(mail.id);
    try {
      await deleteMessage({ data: { id: mail.id } });
      await load();
      setOpenId(null);
    } finally {
      setBusyId(null);
    }
  };

  const dismiss = async (mail) => {
    setBusyId(mail.id);
    try {
      await dismissTracking({ data: { id: mail.id } });
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const { replies, tracked, folders, folderOptions, stats, connected, loading, mailbox } = state;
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

      <StatBanner stats={stats} />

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
            <ReplyQueue
              items={replies}
              folders={folderOptions ?? []}
              openId={openId}
              busyId={busyId}
              onToggle={(id) => setOpenId(openId === id ? null : id)}
              onMove={move}
              onDelete={remove}
              onHandled={handled}
              onOpenDetail={setDetailMail}
              onReply={setReplyMail}
            />
          </section>

          <div className="space-y-10">
            <TrackedList
              items={tracked}
              busyId={busyId}
              onOpen={(mail) => navigate({ to: "/inbox", search: { mail: mail.id } })}
              onDismiss={dismiss}
            />
            <FolderGlance folders={folders} />
          </div>
        </div>
      )}

      <MessageDialog mail={detailMail} onClose={() => setDetailMail(null)} />

      <ReplyDialog mail={replyMail} onClose={() => setReplyMail(null)} onSent={load} />
    </div>
  );
}