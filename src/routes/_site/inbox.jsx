import { useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import ComposeDialog from "@/components/inbox/ComposeDialog";
import InboxRow from "@/components/inbox/InboxRow";
import InboxPagination, { PAGE_SIZES } from "@/components/inbox/InboxPagination";
import MessageDialog from "@/components/inbox/MessageDialog";
import ReplyDialog from "@/components/inbox/ReplyDialog";
import RulePromptDialog from "@/components/inbox/RulePromptDialog";
import {
  deleteMessage,
  fileMessage,
  getInboxView,
  markHandled,
  saveRule,
} from "@/lib/server-fns";

export const Route = createFileRoute("/_site/inbox")({
  component: InboxPage,
  head: () => ({ meta: [{ title: "Inbox — Triage" }] }),
  validateSearch: (search) => ({
    mail: typeof search.mail === "string" && search.mail ? search.mail : undefined,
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

const EMPTY_VIEW = {
  items: [],
  pinned: null,
  counts: {},
  folders: [],
  filed: 0,
  page: 1,
  pageCount: 1,
  total: 0,
};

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
          {item.countKey && counts[item.countKey] ? (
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
  const { mail: focusId } = Route.useSearch();
  const [segment, setSegment] = useState("all");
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

  useEffect(() => {
    let active = true;
    setLoading(true);
    getInboxView({
      data: { focusId: focusId || undefined, page, pageSize, segment },
    })
      .then((result) => {
        if (!active) return;
        setView(result);
        // The server clamps a page that no longer exists, so follow it.
        if (result.page !== page) setPage(result.page);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [focusId, page, pageSize, segment]);

  // Arriving from Today: open that message where it sits in this list, once.
  const revealed = useRef("");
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
      data: { focusId: focusId || undefined, page, pageSize, segment },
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
    } finally {
      setBusyId(null);
    }
  };

  const handled = async (mail) => {
    setBusyId(mail.id);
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
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (mail) => {
    setBusyId(mail.id);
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
  const sections = SECTIONS.filter((section) => segment === "all" || section.id === segment);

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
        <Button
          type="button"
          onClick={() => setComposing(true)}
          className="h-9 shrink-0 gap-1.5 rounded-full px-4 text-[12px]"
        >
          <Plus className="h-4 w-4" strokeWidth={2} />
          New email
        </Button>
      </div>
      {view.filed ? (
        <p className="mt-2 font-mono text-[11px] text-muted-foreground/80">
          {view.filed} more already filed in your folders
        </p>
      ) : null}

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
      </div>

      {loading && items.length === 0 ? (
        <p className="mt-16 text-center text-sm text-muted-foreground">Reading your inbox…</p>
      ) : null}

      {!loading && view.total === 0 && !view.pinned ? (
        <div className="mt-10 rounded-2xl border border-dashed border-border py-14 text-center">
          <p className="font-display text-2xl">Your inbox is clear.</p>
          <p className="mt-1 text-sm text-muted-foreground">No replies owed, nothing unsorted.</p>
        </div>
      ) : null}

      {view.pinned ? (
        <section className="mt-10">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-sm font-medium tracking-tight">Opened from Today</h2>
            <span className="font-mono text-[11px] text-muted-foreground">1</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">The message you picked on Today.</p>
          <ul className="mt-3 border-t border-border/60">
            <InboxRow
              mail={view.pinned}
              folders={view.folders ?? []}
              open={openId === view.pinned.id}
              busy={busyId === view.pinned.id}
              onToggle={() => setOpenId(openId === view.pinned.id ? null : view.pinned.id)}
              onMove={(folder) => move(view.pinned, folder)}
              onDelete={() => remove(view.pinned)}
              onHandled={() => handled(view.pinned)}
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
            <ul className="mt-3 border-t border-border/60">
              {rows.map((mail) => (
                <InboxRow
                  key={mail.id}
                  mail={mail}
                  folders={view.folders ?? []}
                  open={openId === mail.id}
                  busy={busyId === mail.id}
                  onToggle={() => setOpenId(openId === mail.id ? null : mail.id)}
                  onMove={(folder) => move(mail, folder)}
                  onDelete={() => remove(mail)}
                  onHandled={() => handled(mail)}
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

      <ReplyDialog mail={replyMail} onClose={() => setReplyMail(null)} onSent={refresh} />

      <ComposeDialog open={composing} onClose={() => setComposing(false)} />

      <RulePromptDialog
        prompt={rulePrompt}
        busy={ruleBusy}
        onClose={() => setRulePrompt(null)}
        onCreate={createRule}
      />
    </div>
  );
}