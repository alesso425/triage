import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import FolderChip from "@/components/mail/FolderChip";
import { receivedLabel } from "@/lib/format-date";
import { getAutomation } from "@/lib/server-fns";

export const Route = createFileRoute("/_authed/automation")({
  component: AutomationPage,
  head: () => ({ meta: [{ title: "Automation — Triage" }] }),
});

function AutomationPage() {
  const [state, setState] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getAutomation()
      .then(setState)
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="font-display text-[42px] leading-none tracking-tight md:text-[52px]">
        Automation
      </h1>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
        Everything Triage read, judged routine, and filed out of your inbox without asking you.
      </p>

      <div className="mt-8 flex items-baseline gap-3 border-b border-border/60 pb-4">
        <span className="font-display text-[34px] leading-none">{state.total}</span>
        <span className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
          filed without a reply
        </span>
      </div>

      <ul className="divide-y divide-border/60">
        {state.items.map((mail) => (
          <li key={mail.id} className="py-3.5">
            <div className="flex items-baseline gap-3">
              <p className="truncate text-[13px] font-medium">{mail.from_name}</p>
              <span className="ml-auto shrink-0 font-mono text-[10px] text-muted-foreground">
                {receivedLabel(mail.received_at)}
              </span>
            </div>
            <p className="mt-0.5 truncate text-[13px] text-foreground/80">{mail.subject}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <FolderChip name={mail.folder} />
              <span className="truncate text-[11px] text-muted-foreground/80">
                {mail.reason || mail.summary || mail.preview}
              </span>
            </div>
          </li>
        ))}
        {!loading && state.items.length === 0 ? (
          <li className="py-16 text-center text-sm text-muted-foreground">
            Nothing filed away yet — routine mail Triage moves out of your inbox shows up here.
          </li>
        ) : null}
        {loading && state.items.length === 0 ? (
          <li className="py-16 text-center text-sm text-muted-foreground">
            Checking what was filed…
          </li>
        ) : null}
      </ul>
    </div>
  );
}