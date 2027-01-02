import { useEffect, useRef, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  Archive,
  Check,
  ChevronDown,
  FileText,
  Loader2,
  MailOpen,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import ComposeDialog from "@/components/inbox/ComposeDialog";
import DraftsDialog from "@/components/inbox/DraftsDialog";
import InboxRow from "@/components/inbox/InboxRow";
import InboxPagination, { PAGE_SIZES } from "@/components/inbox/InboxPagination";
import ListLayoutToggle from "@/components/layout/ListLayoutToggle";
import useListLayout from "@/hooks/use-list-layout";
import MessageDialog from "@/components/inbox/MessageDialog";
import MoveToFolderMenu from "@/components/inbox/MoveToFolderMenu";
import ReplyDialog from "@/components/inbox/ReplyDialog";
import RulePromptDialog from "@/components/inbox/RulePromptDialog";
import { archiveMessage, bulkInboxAction, deleteMessage, fileMessage, getInboxView, markHandled, setReadState, setFocusedMailbox, syncInbox, saveRule } from "@/lib/server-fns";




export const Route = createFileRoute("/_site/inbox")({
  component: InboxPage,
  head: () => ({ meta: [{ title: "Inbox — Triage" }] }),
  validateSearch: (search) => ({
    mail: typeof search.mail === "string" && search.mail ? search.mail : undefined,
    source: typeof search.source === "string" && search.source ? search.source : undefined,
    segment: ["all", "reply", "important", "unsorted"].includes(search.segment)
      ? search.segment
      : undefined,
    quickFilter: ["all", "unread", "past_week", "past_month"].includes(search.quickFilter)
      ? search.quickFilter
      : undefined,
  }),
});

const SEGMENTS = [
  { id: "all", label: "Everything" },
  { id: "reply", label: "Needs reply", countKey: "reply" },
  { id: "important", label: "Important", countKey: "important" },
  { id: "unsorted", label: "Unsorted", countKey: "unsorted", separated: true },
];

const SECTIONS = [
  { id: "reply", title: "Needs reply", note: "Waiting on an answer from you." },
  { id: "important", title: "Important", note: "Worth reading, with where Triage put it." },
  { id: "unsorted", title: "Couldn’t be sorted", note: "No folder fit, so Triage left them in the inbox." },
];

const QUICK_FILTERS = [
  { id: "all", label: "All mail" },
  { id: "unread", label: "Unread" },
  { id: "past_week", label: "Past 7 days" },
  { id: "past_month", label: "Past 30 days" },
];

const EMPTY_VIEW = {
  items: [],
  pinned: null,
  counts: {},
  folders: [],
  filed: 0,
  page: 1,
  pageCount: 1,
  total: 0,
  sync: { lastSyncAt: "", error: "" },
};

function QuickFilterMenu({ value, onChange }) {
  const current = QUICK_FILTERS.find((filter) => filter.id === value) || QUICK_FILTERS[0];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="h-9 gap-2 rounded-xl border-border/70 px-3 text-xs font-normal"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
          {current.label}
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" strokeWidth={1.75} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-44">
        <DropdownMenuLabel className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          Quick filter
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
          {QUICK_FILTERS.map((filter) => (
            <DropdownMenuRadioItem key={filter.id} value={filter.id} className="text-[13px]">
              {filter.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function formatSyncTime(value) {
  if (!value) return "Not synced yet";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Sync time unavailable";
  return `Last synced ${date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  })}`;
}

function SegmentBar({ items, segment, counts, onSelect }) {
  return (
    <div className="flex min-w-0 gap-1 overflow-x-auto rounded-xl border border-border/70 bg-card p-1 sm:w-fit">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onSelect(item.id)}
          className={cn(
            "shrink-0 rounded-lg px-3 py-1.5 text-xs transition-colors",
            segment === item.id
              ? "bg-foreground text-background"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          {item.label}
          {item.countKey && counts[item.countKey] !== undefined ? (
            <span
              className={cn(
                "ml-1.5 font-mono text-[10px]",
                segment === item.id ? "text-background/70" : "text-muted-foreground/70"
              )}
            >
              {counts[item.countKey]}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

function InboxPage() {
  const navigate = useNavigate();
  const {
    mail: focusId,
    source: requestedSource,
    segment: requestedSegment,
    quickFilter: requestedQuickFilter,
  } = Route.useSearch();
  const [segment, setSegment] = useState(requestedSegment || "all");
  const [quickFilter, setQuickFilter] = useState(requestedQuickFilter || "all");
  const [query, setQuery] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
  const [view, setView] = useState(EMPTY_VIEW);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [rulePrompt, setRulePrompt] = useState(null);
  const [ruleBusy, setRuleBusy] = useState(false);
  const [detailMail, setDetailMail] = useState(null);
  const [replyMail, setReplyMail] = useState(null);
  const [composing, setComposing] = useState(false);
  const [actionError, setActionError] = useState("");
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [draftsRefreshKey, setDraftsRefreshKey] = useState(0);
  const [composeDraft, setComposeDraft] = useState(null);
  const [replyDraft, setReplyDraft] = useState(null);
  const [draftNotice, setDraftNotice] = useState("");
  const [layout, setLayout] = useListLayout("inbox");

  useEffect(() => {
    if (requestedSegment && requestedSegment !== segment) {
      setSegment(requestedSegment);
      setPage(1);
    }
    if (requestedQuickFilter && requestedQuickFilter !== quickFilter) {
      setQuickFilter(requestedQuickFilter);
      setPage(1);
    }
  }, [requestedSegment, requestedQuickFilter, segment, quickFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchTerm(query.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  // The totals and the folder list only change with the mailbox or the filter,
  // so a page step (and every search keystroke) asks for the rows alone and
  // keeps the numbers already on screen. Re-reading all of them on each of
  // those requests is what pushed one session past the entity read allowance.
  const countsKey = useRef("");
  useEffect(() => {
    let active = true;
    const filterKey = `${requestedSource || ""}|${segment}|${quickFilter}|${pageSize}|${searchTerm}`;
    const skipCounts = Boolean(searchTerm) || countsKey.current === filterKey;
    countsKey.current = filterKey;
    setLoading(true);
    getInboxView({
      data: {
        focusId: focusId || undefined,
        source: requestedSource || undefined,
        page,
        pageSize,
        segment,
        quickFilter,
        query: searchTerm || undefined,
        skipCounts,
      },
    })
      .then((result) => {
        if (!active) return;
        setView((previous) => ({
          ...result,
          counts: result.counts ?? previous.counts,
          folders: result.folders ?? previous.folders,
          filed: result.filed ?? previous.filed,
          total: result.total ?? previous.total,
          pageCount: result.pageCount ?? previous.pageCount,
        }));
        setActionError(result.mailbox?.error || "");
        // The server clamps a page that no longer exists, so follow it.
        if (result.page !== page) setPage(result.page);
      })
      .catch((problem) => {
        if (active) setActionError(problem?.message || "Couldn’t search or read this inbox.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [focusId, requestedSource, page, pageSize, segment, quickFilter, searchTerm]);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [focusId, requestedSource, page, pageSize, segment, quickFilter, searchTerm]);

  // Arriving from Today: open that message where it sits in this list, once.
  const revealed = useRef("");
  const sourceFocus = useRef("");
  useEffect(() => {
    if (!requestedSource || sourceFocus.current === requestedSource) return;
    sourceFocus.current = requestedSource;
    let active = true;
    setFocusedMailbox({ data: { source: requestedSource } })
      .then(() => {
        if (!active) return;
        window.dispatchEvent(new Event("mailboxes:changed"));
        navigate({
          to: "/inbox",
          replace: true,
          search: (previous) => ({ ...previous, source: undefined }),
        });
      })
      .catch((problem) => {
        if (!active) return;
        sourceFocus.current = "";
        setActionError(problem?.message || "Couldn’t open that mailbox.");
      });
    return () => {
      active = false;
    };
  }, [requestedSource, navigate]);

  useEffect(() => {
    if (!focusId || revealed.current === focusId) return;
    if (!(view.items ?? []).some((mail) => mail.id === focusId)) return;
    revealed.current = focusId;
    setOpenId(focusId);
    const node = document.getElementById(`mail-${focusId}`);
    if (node) node.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [focusId, view.items]);

  const refresh = async () => {
    const result = await getInboxView({
      data: {
        focusId: focusId || undefined,
        page,
        pageSize,
        segment,
        quickFilter,
        query: searchTerm || undefined,
      },
    });
    setView(result);
    if (result.page !== page) setPage(result.page);
  };

  const chooseSegment = (next) => {
    setSegment(next);
    setPage(1);
  };

  const choosePageSize = (next) => {
    setPageSize(next);
    setPage(1);
  };

  const chooseQuickFilter = (next) => {
    setQuickFilter(next);
    setPage(1);
  };

  // Acting on a message updates the list in place. Re-reading the whole view
  // after every action is what used to burn through the entity rate limit.
  const applyToView = (mail, change) =>
    setView((prev) => {
      const counted = mail.bucket !== "pinned";
      const counts = { ...(prev.counts ?? {}) };
      if (counted && counts[mail.bucket] !== undefined) {
        counts[mail.bucket] = Math.max(0, counts[mail.bucket] - 1);
      }
      return change({ prev, counts, counted });
    });

  const move = async (mail, folder) => {
    setBusyId(mail.id);
    setActionError("");
    try {
      await fileMessage({ data: { id: mail.id, folder } });
      applyToView(mail, ({ prev, counts, counted }) => ({
        ...prev,
        items: (prev.items ?? []).filter((item) => item.id !== mail.id),
        pinned: prev.pinned?.id === mail.id ? null : prev.pinned,
        counts,
        total: counted ? Math.max(0, (prev.total || 0) - 1) : prev.total,
        filed: counted ? (prev.filed || 0) + 1 : prev.filed,
      }));
      setOpenId(null);
      const sender = mail.from_email || mail.from_name;
      if (sender) setRulePrompt({ sender, folder });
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
      const nextBucket = mail.importance === "high" ? "important" : "unsorted";
      const leavesList = segment === "reply";
      applyToView(mail, ({ prev, counts, counted }) => {
        if (counted && !leavesList) counts[nextBucket] = (counts[nextBucket] || 0) + 1;
        const patched = { ...mail, needs_reply: false, bucket: nextBucket };
        return {
          ...prev,
          items: leavesList
            ? (prev.items ?? []).filter((item) => item.id !== mail.id)
            : (prev.items ?? []).map((item) => (item.id === mail.id ? patched : item)),
          pinned: prev.pinned?.id === mail.id ? patched : prev.pinned,
          counts,
          total: counted && leavesList ? Math.max(0, (prev.total || 0) - 1) : prev.total,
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
      applyToView(mail, ({ prev, counts, counted }) => ({
        ...prev,
        items: (prev.items ?? []).filter((item) => item.id !== mail.id),
        pinned: prev.pinned?.id === mail.id ? null : prev.pinned,
        counts,
        total: counted ? Math.max(0, (prev.total || 0) - 1) : prev.total,
      }));
      setOpenId(null);
    } catch (problem) {
      setActionError(problem?.message || "Couldn’t delete this email.");
    } finally {
      setBusyId(null);
    }
  };

  const archive = async (mail) => {
    setBusyId(mail.id);
    setActionError("");
    try {
      await archiveMessage({ data: { id: mail.id } });
      applyToView(mail, ({ prev, counts, counted }) => ({
        ...prev,
        items: (prev.items ?? []).filter((item) => item.id !== mail.id),
        pinned: prev.pinned?.id === mail.id ? null : prev.pinned,
        counts,
        total: counted ? Math.max(0, (prev.total || 0) - 1) : prev.total,
        filed: counted ? (prev.filed || 0) + 1 : prev.filed,
      }));
      setOpenId(null);
    } catch (problem) {
      setActionError(problem?.message || "Couldn’t archive this email.");
    } finally {
      setBusyId(null);
    }
  };

  const performBulk = async (action, folder) => {
    const ids = [...selectedIds];
    if (!ids.length || bulkBusy) return;
    setBulkBusy(true);
    setActionError("");
    try {
      const result = await bulkInboxAction({
        data: { ids, action, folder },
      });
      const failures = result.failures || [];
      setSelectedIds(new Set(failures.map((failure) => failure.id)));
      setOpenId(null);
      if (failures.length) {
        setActionError(
          `${failures.length} of ${ids.length} actions failed: ${failures
            .slice(0, 3)
            .map((failure) => {
              const mail = items.find((item) => item.id === failure.id);
              return `${mail?.from_name || failure.id}: ${failure.error}`;
            })
            .join("; ")}`
        );
      }
      try {
        await refresh();
      } catch (problem) {
        const refreshError = problem?.message || "the inbox could not refresh.";
        setActionError((current) =>
          [current, `Actions finished, but ${refreshError}`].filter(Boolean).join(" ")
        );
      }
    } catch (problem) {
      setActionError(problem?.message || "Couldn’t apply the selected action.");
    } finally {
      setBulkBusy(false);
    }
  };

  const syncNow = async () => {
    if (syncing) return;
    setSyncing(true);
    setActionError("");
    try {
      const result = await syncInbox();
      if (result.skipped) {
        setActionError("A mailbox sync is already running.");
      } else if (result.errors?.length) {
        setActionError(
          result.errors
            .slice(0, 3)
            .map((failure) => failure.error || failure.source || "Mailbox sync failed.")
            .join("; ")
        );
      }
      await refresh();
    } catch (problem) {
      setActionError(problem?.message || "Couldn’t sync this inbox.");
    } finally {
      setSyncing(false);
    }
  };

  const closeCompose = () => {
    setComposing(false);
    setComposeDraft(null);
  };

  const closeReply = () => {
    setReplyMail(null);
    setReplyDraft(null);
  };

  const resumeDraft = (draft) => {
    setDraftsOpen(false);
    setDraftNotice("");
    if (draft.draft_type === "compose") {
      setComposeDraft(draft);
      setComposing(true);
      return;
    }
    if (draft.replyMail) {
      setReplyDraft(draft);
      setReplyMail(draft.replyMail);
    }
  };

  const onDraftSaved = (draft) => {
    setDraftsRefreshKey((value) => value + 1);
    setDraftNotice(`Saved to ${draft?.provider || "mailbox"} Drafts.`);
  };

  const onMessageSent = async (result) => {
    setDraftsRefreshKey((value) => value + 1);
    if (result?.draft_cleanup_error) {
      setActionError(`Message sent, but ${result.draft_cleanup_error}`);
    }
    try {
      await refresh();
    } catch (problem) {
      setActionError(problem?.message || "Message sent, but the inbox could not refresh.");
    }
  };

  const toggleReadState = async (mail) => {
    setBusyId(mail.id);
    setActionError("");
    const is_read = !mail.is_read;
    try {
      await setReadState({ data: { id: mail.id, is_read } });
      setView((prev) => ({
        ...prev,
        items: (prev.items ?? []).map((item) =>
          item.id === mail.id ? { ...item, is_read } : item
        ),
        pinned: prev.pinned?.id === mail.id ? { ...prev.pinned, is_read } : prev.pinned,
      }));
    } catch (problem) {
      setActionError(problem?.message || "Couldn’t update the read state.");
    } finally {
      setBusyId(null);
    }
  };

  const createRule = async () => {
    if (!rulePrompt) return;
    setRuleBusy(true);
    try {
      await saveRule({
        data: { match_value: rulePrompt.sender, target_folder: rulePrompt.folder },
      });
      setRulePrompt(null);
    } finally {
      setRuleBusy(false);
    }
  };

  const items = view.items ?? [];
  const counts = view.counts ?? {};
  const selectedItems = items.filter((mail) => selectedIds.has(mail.id));
  const pageSelected = items.length > 0 && items.every((mail) => selectedIds.has(mail.id));
  const readAction =
    selectedItems.length > 0 && selectedItems.every((mail) => mail.is_read) ? "unread" : "read";
  const sections = SECTIONS.filter((section) => segment === "all" || section.id === segment);

  const togglePageSelection = () => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (pageSelected) items.forEach((mail) => next.delete(mail.id));
      else items.forEach((mail) => next.add(mail.id));
      return next;
    });
  };

  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-[42px] leading-none tracking-tight md:text-[52px]">
            Inbox
          </h1>
          <p className="mt-3 text-sm text-muted-foreground">
            Only what needs you: replies you owe, important reading, and mail Triage couldn’t place.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setDraftsOpen(true)}
            className="h-9 gap-1.5 rounded-full px-3 text-[12px]"
          >
            <FileText className="h-3.5 w-3.5" strokeWidth={1.75} />
            Drafts
          </Button>
          <Button
            type="button"
            onClick={() => {
              setComposeDraft(null);
              setComposing(true);
            }}
            className="h-9 gap-1.5 rounded-full px-4 text-[12px]"
          >
            <Plus className="h-4 w-4" strokeWidth={2} />
            New email
          </Button>
        </div>
      </div>
      {view.filed ? (
        <p className="mt-2 font-mono text-[11px] text-muted-foreground/80">
          {view.filed} more already filed in your folders
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p
          role="status"
          className={cn(
            "text-[11px]",
            view.sync?.error ? "text-destructive" : "text-muted-foreground"
          )}
        >
          {view.sync?.error
            ? `Sync issue: ${view.sync.error}`
            : formatSyncTime(view.sync?.lastSyncAt)}
          {draftNotice ? <span className="ml-2 text-[#3F5B4A]">{draftNotice}</span> : null}
        </p>
        <Button
          type="button"
          variant="ghost"
          onClick={syncNow}
          disabled={syncing}
          className="h-8 gap-1.5 rounded-full px-2.5 text-[11px] text-muted-foreground"
        >
          {syncing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
          )}
          {syncing ? "Syncing…" : "Sync now"}
        </Button>
      </div>

      <div className="mt-8 flex flex-wrap items-center gap-2">
        <SegmentBar
          items={SEGMENTS.filter((item) => !item.separated)}
          segment={segment}
          counts={counts}
          onSelect={chooseSegment}
        />
        <SegmentBar
          items={SEGMENTS.filter((item) => item.separated)}
          segment={segment}
          counts={counts}
          onSelect={chooseSegment}
        />
        <QuickFilterMenu value={quickFilter} onChange={chooseQuickFilter} />
        <ListLayoutToggle layout={layout} onChange={setLayout} label="Inbox" />
      </div>
      {items.length ? (
        <div className="mt-2 flex items-center justify-between gap-3">
          <Button
            type="button"
            variant="ghost"
            onClick={togglePageSelection}
            className="h-7 px-2 text-[11px] text-muted-foreground"
          >
            {pageSelected ? "Clear page selection" : "Select this page"}
          </Button>
          {selectedIds.size ? (
            <div className="flex min-w-0 items-center gap-1 rounded-xl border border-border/70 bg-card px-2 py-1">
              <span className="mr-1 whitespace-nowrap px-1 text-[11px] text-muted-foreground">
                {selectedIds.size} selected
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                title={readAction === "read" ? "Mark selected read" : "Mark selected unread"}
                aria-label={readAction === "read" ? "Mark selected read" : "Mark selected unread"}
                disabled={bulkBusy}
                onClick={() => performBulk(readAction)}
                className="h-8 w-8"
              >
                {readAction === "read" ? (
                  <MailOpen className="h-3.5 w-3.5" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
              </Button>
              <MoveToFolderMenu
                folders={view.folders ?? []}
                busy={bulkBusy}
                onSelect={(folder) => performBulk("move", folder)}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                title="Archive selected"
                aria-label="Archive selected"
                disabled={bulkBusy}
                onClick={() => performBulk("archive")}
                className="h-8 w-8"
              >
                <Archive className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                title="Delete selected"
                aria-label="Delete selected"
                disabled={bulkBusy}
                onClick={() => performBulk("delete")}
                className="h-8 w-8 text-muted-foreground hover:text-destructive"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                title="Clear selection"
                aria-label="Clear selection"
                disabled={bulkBusy}
                onClick={() => setSelectedIds(new Set())}
                className="h-8 w-8"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      <label className="mt-4 flex h-10 max-w-xl items-center gap-2 rounded-xl border border-border/70 bg-card px-3 text-muted-foreground focus-within:border-foreground/40">
        <Search className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search sender, subject, or message content"
          aria-label="Search inbox message content"
          className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
        />
        {query ? (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Clear inbox search"
            className="rounded-full p-1 hover:bg-secondary"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        ) : null}
      </label>

      {actionError ? (
        <p role="alert" className="mt-3 text-xs text-destructive">
          {actionError}
        </p>
      ) : null}

      {loading && items.length === 0 ? (
        <p className="mt-16 text-center text-sm text-muted-foreground">Reading your inbox…</p>
      ) : null}

      {!loading && view.total === 0 && !view.pinned ? (
        <div className="mt-10 rounded-2xl border border-dashed border-border py-14 text-center">
          <p className="font-display text-2xl">
            {searchTerm ? "No matching messages." : "Your inbox is clear."}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {searchTerm
              ? "Try another sender, subject, or phrase from the message."
              : "No replies owed, nothing unsorted."}
          </p>
        </div>
      ) : null}

      {view.pinned ? (
        <section className="mt-10">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-sm font-medium tracking-tight">Opened from Today</h2>
            <span className="font-mono text-[11px] text-muted-foreground">1</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">The message you picked on Today.</p>
          <ul
            className={cn(
              "mt-3",
              layout === "grid" ? "grid gap-3 sm:grid-cols-2" : "border-t border-border/60"
            )}
          >
            <InboxRow
              layout={layout}
              mail={view.pinned}
              folders={view.folders ?? []}
              open={openId === view.pinned.id}
              busy={busyId === view.pinned.id}
              selectable={false}
              selected={false}
              onSelect={() => {}}
              onToggle={() => setOpenId(openId === view.pinned.id ? null : view.pinned.id)}
              onMove={(folder) => move(view.pinned, folder)}
              onArchive={() => archive(view.pinned)}
              onDelete={() => remove(view.pinned)}
              onHandled={() => handled(view.pinned)}
              onReadState={() => toggleReadState(view.pinned)}
              onOpenDetail={() => setDetailMail(view.pinned)}
              onReply={() => setReplyMail(view.pinned)}
            />
          </ul>
        </section>
      ) : null}

      {sections.map((section) => {
        const rows = items.filter((mail) => mail.bucket === section.id);
        if (rows.length === 0) return null;
        return (
          <section key={section.id} className="mt-10">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-sm font-medium tracking-tight">{section.title}</h2>
              <span className="font-mono text-[11px] text-muted-foreground">{rows.length}</span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{section.note}</p>
            <ul
              className={cn(
                "mt-3",
                layout === "grid" ? "grid gap-3 sm:grid-cols-2" : "border-t border-border/60"
              )}
            >
              {rows.map((mail) => (
                <InboxRow
                  key={mail.id}
                  layout={layout}
                  mail={mail}
                  folders={view.folders ?? []}
                  open={openId === mail.id}
                  busy={busyId === mail.id}
                  selected={selectedIds.has(mail.id)}
                  onSelect={() =>
                    setSelectedIds((current) => {
                      const next = new Set(current);
                      if (next.has(mail.id)) next.delete(mail.id);
                      else next.add(mail.id);
                      return next;
                    })
                  }
                  onToggle={() => setOpenId(openId === mail.id ? null : mail.id)}
                  onMove={(folder) => move(mail, folder)}
                  onArchive={() => archive(mail)}
                  onDelete={() => remove(mail)}
                  onHandled={() => handled(mail)}
                  onReadState={() => toggleReadState(mail)}
                  onOpenDetail={() => setDetailMail(mail)}
                  onReply={() => setReplyMail(mail)}
                />
              ))}
            </ul>
          </section>
        );
      })}

      {view.total > 0 ? (
        <InboxPagination
          page={view.page ?? 1}
          pageCount={view.pageCount ?? 1}
          pageSize={pageSize}
          total={view.total}
          onPage={setPage}
          onPageSize={choosePageSize}
        />
      ) : null}

      <MessageDialog mail={detailMail} onClose={() => setDetailMail(null)} />

      <ReplyDialog
        mail={replyMail}
        draft={replyDraft}
        onClose={closeReply}
        onSent={onMessageSent}
        onDraftSaved={onDraftSaved}
      />

      <ComposeDialog
        open={composing}
        draft={composeDraft}
        onClose={closeCompose}
        onSent={onMessageSent}
        onDraftSaved={onDraftSaved}
      />

      <DraftsDialog
        open={draftsOpen}
        onClose={() => setDraftsOpen(false)}
        onResume={resumeDraft}
        refreshKey={draftsRefreshKey}
      />

      <RulePromptDialog
        prompt={rulePrompt}
        busy={ruleBusy}
        onClose={() => setRulePrompt(null)}
        onCreate={createRule}
      />
    </div>
  );
}