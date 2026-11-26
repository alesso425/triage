import { useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { disconnectMailbox, setFocusedMailbox } from "@/lib/server-fns";

const TONES = { gmail: "#B4512F", outlook: "#5B6B8A" };

function toneFor(source) {
  if (TONES[source]) return TONES[source];
  return source.startsWith("imap:") ? "#4F6B63" : "#8A8A85";
}

export default function MailboxSwitcher({ accounts = [] }) {
  const [switching, setSwitching] = useState("");
  const [removing, setRemoving] = useState("");

  const focus = async (source) => {
    setSwitching(source);
    try {
      await setFocusedMailbox({ data: { source } });
      window.location.reload();
    } catch {
      setSwitching("");
    }
  };

  const disconnect = async (account) => {
    if (!window.confirm(`Disconnect ${account.label}? Its messages leave Triage.`)) return;
    setRemoving(account.source);
    try {
      await disconnectMailbox({ data: { source: account.source } });
      window.location.reload();
    } catch {
      setRemoving("");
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
          {accounts.map((account) => {
            const busy = switching === account.source || removing === account.source;
            return (
              <li key={account.source} className="relative">
                <button
                  type="button"
                  onClick={() => focus(account.source)}
                  disabled={account.focused || switching !== "" || removing !== ""}
                  aria-pressed={account.focused}
                  className={cn(
                    "flex w-full items-start gap-2 rounded-xl px-2 py-1.5 text-left transition-colors",
                    account.focused ? "bg-secondary" : "hover:bg-secondary/70"
                  )}
                >
                  <span
                    className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: toneFor(account.source) }}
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
                      {removing === account.source
                        ? "disconnecting"
                        : account.email || "linked"}
                    </span>
                  </span>
                </button>
                {account.source.startsWith("imap:") ? (
                  <button
                    type="button"
                    onClick={() => disconnect(account)}
                    disabled={busy}
                    title={`Disconnect ${account.label}`}
                    className="absolute right-1 top-1.5 rounded-full p-1 text-muted-foreground transition-colors hover:bg-background hover:text-foreground disabled:opacity-40"
                  >
                    <X className="h-3 w-3" strokeWidth={2} />
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <p className="mt-2.5 text-[10px] leading-relaxed text-muted-foreground">
        Today, Inbox, Folders and Rules follow the mailbox in focus.
      </p>
    </div>
  );
}