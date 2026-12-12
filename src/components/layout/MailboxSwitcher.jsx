import { useState } from "react";
import { Flag, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { disconnectMailbox, setFocusedMailbox } from "@/lib/server-fns";


const TONES = { gmail: "#B4512F", outlook: "#5B6B8A" };

function toneFor(source) {
  if (TONES[source]) return TONES[source];
  return source.startsWith("imap:") ? "#4F6B63" : "#8A8A85";
}

export default function MailboxSwitcher({ accounts = [], compact = false }) {
  const [switching, setSwitching] = useState("");
  const [removing, setRemoving] = useState("");
  const [error, setError] = useState("");
  const selected = accounts.find((account) => account.focused);

  const focus = async (source) => {
    if (!source || switching || removing) return;
    setError("");
    setSwitching(source);
    try {
      await setFocusedMailbox({ data: { source } });
      window.location.reload();
    } catch (problem) {
      setError(problem?.message || "Couldn’t switch mailboxes. Try again.");
    } finally {
      setSwitching("");
    }
  };

  const disconnect = async (account) => {
    if (!window.confirm(`Disconnect ${account.label}? Its messages leave Triage.`)) return;
    setError("");
    setRemoving(account.source);
    try {
      await disconnectMailbox({ data: { source: account.source } });
      window.location.reload();
    } catch (problem) {
      setError(problem?.message || `Couldn’t disconnect ${account.label}. Try again.`);
    } finally {
      setRemoving("");
    }
  };

  if (compact) {
    return (
      <div className="mt-4">
        <div className="flex items-center gap-2">
          <label htmlFor="mobile-mailbox-select" className="sr-only">
            Select mailbox
          </label>
          <select
            id="mobile-mailbox-select"
            value={selected?.source || ""}
            onChange={(event) => focus(event.target.value)}
            disabled={!accounts.length || switching !== "" || removing !== ""}
            className="h-10 min-w-0 flex-1 rounded-xl border-2 border-foreground/25 bg-card px-3 text-sm font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
          >
            {!accounts.length ? <option value="">No mailbox connected</option> : null}
            {accounts.map((account) => (
              <option key={account.source} value={account.source}>
                {account.label} · {account.error ? "reconnect needed" : account.email || "linked"} · {account.importantCount || 0} important
              </option>
            ))}
          </select>
          {selected ? (
            <span
              aria-label={`${selected.importantCount || 0} important emails`}
              title={`${selected.importantCount || 0} important emails`}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-[#8A6A2F]/25 bg-[#8A6A2F]/10 px-2.5 text-[11px] font-medium text-[#8A6A2F]"
            >
              <Flag className="h-3 w-3" aria-hidden="true" strokeWidth={2} />
              {selected.importantCount || 0}
            </span>
          ) : null}
        </div>
        {error ? (
          <p role="alert" className="mt-2 text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-border/70 bg-card p-4">
      <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Mailboxes</p>

      {accounts.length === 0 ? (
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          Link a mailbox in Setup Triage.
        </p>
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
                    "flex w-full items-start gap-2 rounded-xl border px-2 py-1.5 text-left transition-colors",
                    account.focused
                      ? "border-foreground/25 bg-secondary ring-1 ring-foreground/10"
                      : "border-transparent hover:bg-secondary/70"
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
                          Selected
                        </span>
                      ) : switching === account.source ? (
                        <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                          switching
                        </span>
                      ) : null}
                    </span>
                    <span
                      className={cn(
                        "block truncate text-[11px] text-muted-foreground",
                        account.error && "text-destructive"
                      )}
                    >
                      {removing === account.source
                        ? "disconnecting"
                        : account.error || account.email || "linked"}
                    </span>
                  </span>
                  <span
                    aria-label={`${account.importantCount || 0} important emails`}
                    title={`${account.importantCount || 0} important emails`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#8A6A2F]/10 px-2 py-1 text-[10px] font-medium text-[#8A6A2F]"
                  >
                    <Flag className="h-3 w-3" aria-hidden="true" strokeWidth={2} />
                    {account.importantCount || 0}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => disconnect(account)}
                  disabled={busy}
                  title={`Disconnect ${account.label}`}
                  className="absolute right-1 top-1.5 rounded-full p-1 text-muted-foreground transition-colors hover:bg-background hover:text-foreground disabled:opacity-40"
                >
                  <X className="h-3 w-3" strokeWidth={2} />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {error ? (
        <p role="alert" className="mt-3 text-xs leading-relaxed text-destructive">
          {error}
        </p>
      ) : null}

      <p className="mt-2.5 text-[10px] leading-relaxed text-muted-foreground">
        Today, Inbox, Folders and Rules follow the mailbox in focus.
      </p>
    </div>
  );
}