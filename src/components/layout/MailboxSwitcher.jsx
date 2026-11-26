import { useState } from "react";
import { cn } from "@/lib/utils";
import { setFocusedMailbox } from "@/lib/server-fns";

const TONES = { gmail: "#B4512F", outlook: "#5B6B8A" };

export default function MailboxSwitcher({ accounts = [] }) {
  const [switching, setSwitching] = useState("");

  const focus = async (source) => {
    setSwitching(source);
    try {
      await setFocusedMailbox({ data: { source } });
      window.location.reload();
    } catch {
      setSwitching("");
    }
  };

  return (
    <div className="rounded-2xl border border-border/70 bg-card p-4">
      <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Mailboxes</p>

      {accounts.length === 0 ? (
        <>
          <p className="mt-2 text-sm font-medium">None linked</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Link a mailbox in Setup Triage.
          </p>
        </>
      ) : (
        <ul className="mt-2 space-y-1">
          {accounts.map((account) => (
            <li key={account.source}>
              <button
                type="button"
                onClick={() => focus(account.source)}
                disabled={account.focused || switching !== ""}
                aria-pressed={account.focused}
                className={cn(
                  "flex w-full items-start gap-2 rounded-xl px-2 py-1.5 text-left transition-colors",
                  account.focused ? "bg-secondary" : "hover:bg-secondary/70"
                )}
              >
                <span
                  className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: TONES[account.source] || "#8A8A85" }}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 truncate text-sm font-medium leading-tight">
                    {account.label}
                    {account.focused ? (
                      <span className="rounded-full bg-foreground px-1.5 py-0.5 text-[9px] uppercase tracking-[0.12em] text-background">
                        Focus
                      </span>
                    ) : switching === account.source ? (
                      <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                        switching
                      </span>
                    ) : null}
                  </span>
                  <span className="block truncate text-[11px] text-muted-foreground">
                    {account.email || "linked"}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-2.5 text-[10px] leading-relaxed text-muted-foreground">
        Today, Inbox, Folders and Rules follow the mailbox in focus.
      </p>
    </div>
  );
}