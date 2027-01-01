import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { format } from "date-fns";
import { FileText, Inbox, Loader2, Plus, RefreshCw } from "lucide-react";
import StatBanner from "@/components/dashboard/StatBanner";
import ImportantWeek from "@/components/dashboard/ImportantWeek";
import UnsubscribeSuggestions from "@/components/dashboard/UnsubscribeSuggestions";
import ReplyQueue from "@/components/dashboard/ReplyQueue";
import TrackedList from "@/components/dashboard/TrackedList";
import FolderGlance from "@/components/dashboard/FolderGlance";
import ConnectPrompt from "@/components/dashboard/ConnectPrompt";
import SetupPrompt from "@/components/dashboard/SetupPrompt";
import RuleSuggestions from "@/components/dashboard/RuleSuggestions";
import ComposeDialog from "@/components/inbox/ComposeDialog";
import DraftsDialog from "@/components/inbox/DraftsDialog";
import MessageDialog from "@/components/inbox/MessageDialog";
import ReplyDialog from "@/components/inbox/ReplyDialog";
import { deleteMessage, dismissTracking, fileMessage, getDashboard, markHandled, setReadState, syncInbox } from "@/lib/server-fns";


export const Route = createFileRoute("/_site/")({
  component: TodayPage,
  head: () => ({ meta: [{ title: "Today — Triage" }] }),
});

const EMPTY = {
  loading: true,
  connected: false,
  mailbox: { label: "Gmail", email: "" },
  replies: [],
  tracked: [],
  important: [],
  importantTotal: 0,
  unsubscribe: [],
  folders: [],
  folderOptions: [],
  suggestions: [],
  nativeRulesSupported: true,
  stats: { replies: 0, tracked: 0, important: 0, unread: 0, unsorted: 0, drafts: 0, filed: 0, total: 0 },
  sync: { lastSyncAt: "", error: "", timezone: "America/New_York" },
};

function TodayPage() {
  const navigate = useNavigate();
  const [state, setState] = useState(EMPTY);
  const [openId, setOpenId] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [detailMail, setDetailMail] = useState(null);
  const [replyMail, setReplyMail] = useState(null);
  const [composing, setComposing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [syncError, setSyncError] = useState("");
  const [actionError, setActionError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [draftsRefreshKey, setDraftsRefreshKey] = useState(0);
  const [composeDraft, setComposeDraft] = useState(null);
  const [replyDraft, setReplyDraft] = useState(null);
  const today = useMemo(() => new Date(), []);

  // One retry: a preview reload or a brief provider hiccup shouldn't leave the
  // page looking as though the mailbox were disconnected.
  const load = useCallback(async (refreshInbox = false, automatic = false) => {
    if (refreshInbox) setSyncing(true);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        let data = await getDashboard();
        if (data.setupComplete === false) {
          if (refreshInbox) setSyncing(false);
          navigate({ to: "/setup", replace: true });
          return;
        }
        if (refreshInbox && data.connected) {
          try {
            const result = await syncInbox({ data: { automatic } });
            if (result.errors?.length) {
              setSyncError(
                result.errors
                  .map((item) => {
                    if (item.failedMoves?.length) {
                      return `${item.source}: ${item.failedMoves
                        .map(
                          (failure) =>
                            `${failure.subject} → ${failure.target_folder || "Inbox"}: ${failure.error}`
                        )
                        .join("; ")}`;
                    }
                    return `${item.source || "Mailbox sync"}: ${item.error || "failed."}`;
                  })
                  .join(" · ")
              );
            } else {
              setSyncError("");
            }
            data = await getDashboard();
          } catch (problem) {
            setSyncError(problem?.message || "Mailbox sync failed.");
          }
        }
        setLoadError(false);
        setState({ loading: false, ...data });
        if (refreshInbox) setSyncing(false);
        return;
      } catch (problem) {
        // A refused read asks for a wait, so retrying straight away would only
        // spend more of the same allowance.
        if (/rate limit/i.test(problem?.message || "")) break;
        await new Promise((resolve) => setTimeout(resolve, 700));
      }
    }
    setState((prev) => ({ ...prev, loading: false }));
    setLoadError(true);
    if (refreshInbox) setSyncing(false);
  }, [navigate]);

  useEffect(() => {
    load(true, true);
  }, [load]);

  // Acting on a message updates Today in place: re-reading the whole dashboard
  // after every action is what used to burn through the entity rate limit.
  const dropMail = (mail, { filed = false, deleted = false } = {}) =>
    setState((prev) => {
      const inReplies = (prev.replies ?? []).some((item) => item.id === mail.id);
      const inTracked = (prev.tracked ?? []).some((item) => item.id === mail.id);
      const stats = { ...prev.stats };
      if (inReplies) stats.replies = Math.max(0, (stats.replies || 0) - 1);
      if (inTracked) stats.tracked = Math.max(0, (stats.tracked || 0) - 1);
      if (filed) stats.filed = (stats.filed || 0) + 1;
      if (deleted) stats.total = Math.max(0, (stats.total || 0) - 1);
      // Filing keeps a message in the week's important list; only a delete takes
      // it out, because the message itself is gone.
      const wasImportant = (prev.important ?? []).some((item) => item.id === mail.id);
      if (deleted && wasImportant) {
        stats.important = Math.max(0, (stats.important || 0) - 1);
      }
      return {
        ...prev,
        replies: (prev.replies ?? []).filter((item) => item.id !== mail.id),
        tracked: (prev.tracked ?? []).filter((item) => item.id !== mail.id),
        important: deleted
          ? (prev.important ?? []).filter((item) => item.id !== mail.id)
          : prev.important,
        stats,
      };
    });

  const move = async (mail, folder) => {
    setBusyId(mail.id);
    setActionError("");
    try {
      await fileMessage({ data: { id: mail.id, folder } });
      dropMail(mail, { filed: true });
      setState((prev) => ({
        ...prev,
        important: (prev.important ?? []).map((item) =>
          item.id === mail.id ? { ...item, folder, needs_reply: false } : item
        ),
      }));
      setOpenId(null);
    } catch (problem) {
      setActionError(problem?.message || "Couldn’t move this email.");
    } finally {
      setBusyId(null);
    }
  };

  const handled = async (mail) => {
    setBusyId(mail.id);
    setActionError("");
    try {
      await markHandled({ data: { id: mail.id } });
      setState((prev) => {
        const inReplies = (prev.replies ?? []).some((item) => item.id === mail.id);
        const becomesTracked =
          inReplies && mail.importance === "high" && !mail.tracking_dismissed;
        return {
          ...prev,
          replies: (prev.replies ?? []).filter((item) => item.id !== mail.id),
          important: (prev.important ?? []).map((item) =>
            item.id === mail.id ? { ...item, needs_reply: false } : item
          ),
          tracked: becomesTracked
            ? [
                { ...mail, needs_reply: false },
                ...(prev.tracked ?? []).filter((item) => item.id !== mail.id),
              ]
            : prev.tracked,
          stats: {
            ...prev.stats,
            replies: inReplies ? Math.max(0, (prev.stats.replies || 0) - 1) : prev.stats.replies,
            tracked: becomesTracked ? (prev.stats.tracked || 0) + 1 : prev.stats.tracked,
          },
        };
      });
      setOpenId(null);
    } catch (problem) {
      setActionError(problem?.message || "Couldn’t update this email.");
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (mail) => {
    setBusyId(mail.id);
    setActionError("");
    try {
      await deleteMessage({ data: { id: mail.id } });
      dropMail(mail, { deleted: true });
      setOpenId(null);
    } catch (problem) {
      setActionError(problem?.message || "Couldn’t delete this email.");
    } finally {
      setBusyId(null);
    }
  };

  const dismiss = async (mail) => {
    setBusyId(mail.id);
    try {
      await dismissTracking({ data: { id: mail.id } });
      setState((prev) => {
        const inTracked = (prev.tracked ?? []).some((item) => item.id === mail.id);
        return {
          ...prev,
          tracked: (prev.tracked ?? []).filter((item) => item.id !== mail.id),
          stats: {
            ...prev.stats,
            tracked: inTracked ? Math.max(0, (prev.stats.tracked || 0) - 1) : prev.stats.tracked,
          },
        };
      });
    } finally {
      setBusyId(null);
    }
  };

  const updateReadState = async (mail) => {
    setBusyId(mail.id);
    setActionError("");
    try {
      const nextRead = !mail.is_read;
      await setReadState({ data: { id: mail.id, is_read: nextRead } });
      setState((prev) => {
        const patch = (list) =>
          (list ?? []).map((item) =>
            item.id === mail.id ? { ...item, is_read: nextRead } : item
          );
        return {
          ...prev,
          replies: patch(prev.replies),
          tracked: patch(prev.tracked),
          important: patch(prev.important),
          stats: {
            ...prev.stats,
            unread: Math.max(0, (prev.stats.unread || 0) + (nextRead ? -1 : 1)),
          },
        };
      });
    } catch (problem) {
      setActionError(problem?.message || "Couldn’t update the read state.");
    } finally {
      setBusyId(null);
    }
  };

  const resumeDraft = (draft) => {
    setDraftsOpen(false);
    if (draft.draft_type === "compose") {
      setComposeDraft(draft);
      setComposing(true);
    } else if (draft.replyMail) {
      setReplyDraft(draft);
      setReplyMail(draft.replyMail);
    }
  };

  const onDraftSaved = () => {
    setDraftsRefreshKey((value) => value + 1);
    load();
  };

  const onMessageSent = async (result) => {
    if (result?.draft_cleanup_error) {
      setActionError(`Message sent, but ${result.draft_cleanup_error}`);
    }
    await load();
  };

  const {
    replies,
    tracked,
    important,
    importantTotal,
    unsubscribe,
    folders,
    folderOptions,
    suggestions,
    nativeRulesSupported,
    stats,
    connected,
    loading,
    mailbox,
  } = state;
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
          onClick={() => setComposing(true)}
          className="inline-flex items-center gap-2 rounded-full bg-foreground px-4 py-2.5 text-xs text-background transition-opacity hover:opacity-85"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2} />
          New email
        </button>
      </div>

      <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
        {loadError
          ? "Your mailbox is still linked — Triage just couldn’t read it this time."
          : connected
            ? `${stats.replies} need a reply · ${stats.tracked} important to track.`
            : `Link ${mailbox.label} and Triage will read your inbox, decide what needs you and file the rest.`}
      </p>
      {!loadError && !connected && !loading ? <ConnectPrompt label={mailbox.label} /> : null}
      {state.missingAccounts?.length ? <SetupPrompt accounts={state.missingAccounts} /> : null}
      {syncError || state.sync?.error ? (
        <p role="alert" className="mt-4 text-xs text-destructive">
          Mailbox sync issue: {syncError || state.sync.error}. Showing the most recently saved inbox.
        </p>
      ) : null}
      {actionError ? (
        <p role="alert" className="mt-3 text-xs text-destructive">
          {actionError}
        </p>
      ) : null}

      {connected ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-[11px]">
          <p role="status" className={state.sync?.error ? "text-destructive" : "text-muted-foreground"}>
            {syncing
              ? "Checking your mailbox…"
              : state.sync?.lastSyncAt
                ? `Last synced ${new Date(state.sync.lastSyncAt).toLocaleTimeString("en-US", {
                    hour: "numeric",
                    minute: "2-digit",
                      timeZone: state.sync.timezone || "America/New_York",
                  })}`
                : "Mailbox hasn’t synced yet"}
          </p>
          <button
            type="button"
            onClick={() => load(true)}
            disabled={syncing || loading}
            className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
          >
            {syncing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
            )}
            Sync now
          </button>
        </div>
      ) : null}

      {connected ? (
        <div className="mt-6 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              navigate({ to: "/inbox", search: { segment: "all", quickFilter: "all" } })
            }
            className="inline-flex h-9 items-center gap-2 rounded-full border border-border/70 bg-card px-3 text-[11px] transition-colors hover:border-foreground/30"
          >
            <Inbox className="h-3.5 w-3.5" />
            Open inbox
          </button>
          {stats.drafts > 0 ? (
            <button
              type="button"
              onClick={() => setDraftsOpen(true)}
              className="inline-flex h-9 items-center gap-2 rounded-full border border-border/70 bg-card px-3 text-[11px] transition-colors hover:border-foreground/30"
            >
              <FileText className="h-3.5 w-3.5" />
              Continue draft{stats.drafts === 1 ? "" : "s"} · {stats.drafts}
            </button>
          ) : null}
        </div>
      ) : null}

      {connected ? <StatBanner stats={stats} /> : null}

      {connected && !loadError && !isEmpty ? (
        <ImportantWeek
          items={important}
          total={importantTotal}
          busyId={busyId}
          onOpen={setDetailMail}
          onReply={setReplyMail}
        />
      ) : null}

      {loadError ? (
        <div className="mt-10 rounded-2xl border border-dashed border-border px-6 py-14 text-center">
          <p className="font-display text-2xl">Couldn’t read your inbox.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Nothing has changed in your mailbox. Try once more.
          </p>
          <button
            type="button"
            onClick={() => load(true)}
            className="mt-5 inline-flex items-center gap-2 rounded-full bg-foreground px-4 py-2 text-xs text-background transition-opacity hover:opacity-85"
          >
            Try again
          </button>
        </div>
      ) : isEmpty ? (
        <div className="mt-10 rounded-2xl border border-dashed border-border px-6 py-14 text-center">
          <p className="font-display text-2xl">
            {connected ? "No mail read yet." : "Your mailbox isn’t linked."}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {connected
              ? "New mail appears here as Triage reads your inbox."
              : `Approve the ${mailbox.label} connection when you’re ready — nothing is read until then.`}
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
              onReadState={updateReadState}
              onOpenDetail={setDetailMail}
              onReply={setReplyMail}
            />
          </section>

          <div className="space-y-10">
            <TrackedList
              items={tracked}
              busyId={busyId}
              onOpen={(mail) =>
                navigate({
                  to: "/inbox",
                  search: { mail: mail.id, segment: "all", quickFilter: "all" },
                })
              }
              onDismiss={dismiss}
            />
            <FolderGlance folders={folders} />
          </div>
        </div>
      )}

      {connected ? (
        <UnsubscribeSuggestions items={unsubscribe} onChanged={load} />
      ) : null}

      {connected ? (
        <RuleSuggestions
          suggestions={suggestions}
          supported={nativeRulesSupported}
          onChanged={load}
        />
      ) : null}

      <MessageDialog mail={detailMail} onClose={() => setDetailMail(null)} />

      <ReplyDialog
        mail={replyMail}
        draft={replyDraft}
        onClose={() => {
          setReplyMail(null);
          setReplyDraft(null);
        }}
        onSent={onMessageSent}
        onDraftSaved={onDraftSaved}
      />

      <ComposeDialog
        open={composing}
        draft={composeDraft}
        onClose={() => {
          setComposing(false);
          setComposeDraft(null);
        }}
        onSent={onMessageSent}
        onDraftSaved={onDraftSaved}
      />
      <DraftsDialog
        open={draftsOpen}
        onClose={() => setDraftsOpen(false)}
        onResume={resumeDraft}
        refreshKey={draftsRefreshKey}
      />
    </div>
  );
}