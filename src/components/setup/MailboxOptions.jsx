import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import ImapConnectDialog from "@/components/setup/ImapConnectDialog";
import { getOAuthSetup } from "@/lib/server-fns";

const GMAIL_TONE = "#B4512F";
const OUTLOOK_TONE = "#5B6B8A";

const OTHER = [
  { id: "outlook", label: "Outlook", note: "Microsoft" },
  { id: "aol", label: "AOL", note: "IMAP" },
  { id: "yahoo", label: "Yahoo", note: "IMAP" },
  { id: "imap", label: "Other IMAP", note: "IMAP" },
];

const IMAP_SOURCES = new Set(["aol", "yahoo", "imap"]);
const IMAP_TONE = "#4F6B63";

export default function MailboxOptions({ accounts = [], allowRestore = false, onChanged }) {
  const [checking, setChecking] = useState("");
  const [imap, setImap] = useState({ open: false, preset: "yahoo", repairAccount: null });
  const [note, setNote] = useState("");
  const [setupUri, setSetupUri] = useState("");
  const [origin, setOrigin] = useState("");
  const [ready, setReady] = useState({ gmail: true, outlook: true });

  // Back from the visitor's own Google/Microsoft sign-in, or from one that failed.
  useEffect(() => {
    setOrigin(window.location.origin);
    getOAuthSetup().then(setReady).catch(() => {});
    const params = new URLSearchParams(window.location.search);
    const linked = params.get("linked");
    const failed = params.get("link_error");
    const restored = params.get("restored");
    const recoveryFailed = params.get("restore_error");
    if (linked) {
      setNote(
        `${linked === "gmail" ? "Gmail" : "Outlook"} is linked — choose this mailbox’s folders below.`
      );
      window.dispatchEvent(new Event("mailboxes:changed"));
      onChanged?.();
    } else if (restored) {
      setNote("Your previous Triage workspace has been restored.");
      window.dispatchEvent(new Event("mailboxes:changed"));
      onChanged?.();
    } else if (failed) {
      setNote(failed || params.get("reason") || "Couldn’t link that mailbox.");
    } else if (recoveryFailed) {
      setNote(
        recoveryFailed === "cancelled"
          ? "Workspace recovery was cancelled."
          : recoveryFailed === "not_configured"
            ? "Workspace recovery isn’t configured yet."
            : recoveryFailed === "not_found"
              ? "No recoverable workspace matched that provider identity. Older OAuth connections may need reauthorization from their original browser session; otherwise connect a mailbox to start a new workspace."
              : "Couldn’t verify that provider account. Please try again."
      );
    }
    if (linked || failed || restored || recoveryFailed) {
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  const gmail = accounts.find((account) => account.source === "gmail");
  const outlook = accounts.find((account) => account.source === "outlook");
  const imapAccounts = accounts.filter((account) => account.source.startsWith("imap:"));

  const scrollTo = (source) => {
    const target = document.getElementById(`mailbox-${source}`);
    if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const connected = async (result) => {
    setImap({ open: false, preset: "yahoo", repairAccount: null });
    setSetupUri("");
    setNote(`${result.label} is linked — choose the folders Triage may use below.`);
    window.dispatchEvent(new Event("mailboxes:changed"));
    await onChanged?.(result);
    scrollTo(result.source);
  };

  const retryAccount = async (source) => {
    setChecking(`retry:${source}`);
    setNote("");
    try {
      await onChanged?.();
    } catch (problem) {
      setNote(problem?.message || "Couldn’t verify this mailbox. Try again.");
    } finally {
      setChecking("");
    }
  };

  const manageAccount = (source, account) => {
    if (source.startsWith("imap:")) {
      if (account?.connectionStatus === "reconnect_required") {
        setImap({ open: true, preset: "custom", repairAccount: account });
        return;
      }
      if (account?.connectionStatus === "temporarily_unavailable") return retryAccount(source);
      return scrollTo(source);
    }
    if (!account) return connect(source);
    if (account.connectionStatus === "reconnect_required") return connect(source);
    if (account.connectionStatus === "temporarily_unavailable") return retryAccount(source);
    return scrollTo(source);
  };

  const accountActionLabel = (source, account) => {
    if (checking === source || checking === `retry:${source}`) return "checking";
    if (!account) return "connect";
    if (account.connectionStatus === "reconnect_required") return "reconnect";
    if (account.connectionStatus === "temporarily_unavailable") return "retry";
    return "connected";
  };

  // Gmail and Outlook open the visitor's own sign-in. Their tokens stay in the
  // visitor's workspace and are never shared with another mailbox account.
  const connect = (source) => {
    if (IMAP_SOURCES.has(source)) {
      setImap({ open: true, preset: source === "imap" ? "custom" : source });
      return;
    }
    if (ready[source] === false) {
      setSetupUri(`${window.location.origin}/api/oauth/${source}/callback`);
      setNote(
        `Add your ${source === "gmail" ? "Google" : "Microsoft"} OAuth client ID and secret on the Secrets page, and register this redirect URI in that OAuth app, then try again.`
      );
      return;
    }
    setChecking(source);
    setNote("");
    setSetupUri("");
    window.location.href = `/api/oauth/${source}/start`;
  };

  const restore = (source) => {
    if (ready[source] === false) {
      setSetupUri(`${window.location.origin}/api/oauth/${source}/callback`);
      setNote(
        `Add your ${source === "gmail" ? "Google" : "Microsoft"} OAuth client ID and secret on the Secrets page before trying workspace recovery.`
      );
      return;
    }
    setChecking(`restore:${source}`);
    setNote("");
    setSetupUri("");
    window.location.href = `/api/oauth/${source}/restore`;
  };

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => manageAccount("gmail", gmail)}
          disabled={checking === "gmail" || checking === "retry:gmail"}
          className={cn(
            "inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[13px] transition-colors",
            gmail
              ? "border-foreground/25 bg-card hover:border-foreground/50"
              : "border-dashed border-border text-muted-foreground hover:border-foreground/30 hover:text-foreground"
          )}
        >
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: GMAIL_TONE }}
          />
          Gmail
          <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
            {accountActionLabel("gmail", gmail)}
          </span>
        </button>

        {outlook ? (
          <button
            type="button"
            onClick={() => manageAccount("outlook", outlook)}
            disabled={checking === "outlook" || checking === "retry:outlook"}
            className="inline-flex items-center gap-2 rounded-full border border-foreground/25 bg-card px-4 py-2 text-[13px] transition-colors hover:border-foreground/50"
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: OUTLOOK_TONE }}
            />
            Outlook
            <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
              {accountActionLabel("outlook", outlook)}
            </span>
          </button>
        ) : null}

        {imapAccounts.map((account) => (
          <button
            key={account.source}
            type="button"
            onClick={() => manageAccount(account.source, account)}
            disabled={checking === `retry:${account.source}`}
            className="inline-flex items-center gap-2 rounded-full border border-foreground/25 bg-card px-4 py-2 text-[13px] transition-colors hover:border-foreground/50"
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: IMAP_TONE }} />
            {account.label}
            <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
              {accountActionLabel(account.source, account)}
            </span>
          </button>
        ))}

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-full border border-dashed border-border px-4 py-2 text-[13px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-border" />
              Other email
              <ChevronDown className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-60 rounded-xl">
            {OTHER.map((item) => (
              <DropdownMenuItem
                key={item.id}
                onSelect={() => connect(item.id)}
                className="flex items-center justify-between gap-3 text-[13px]"
              >
                <span>{item.label}</span>
                <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
                  {item.note}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <p className="mt-2.5 max-w-xl text-[12px] leading-relaxed text-muted-foreground">
        Triage reads and files your mail only after you connect a mailbox.{" "}
        <Link
          to="/privacy"
          className="text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
        >
          Read the Privacy Policy
        </Link>
        .
      </p>

      {accounts.length > 0 ? (
        <p className="mt-2.5 max-w-xl text-[12px] leading-relaxed text-muted-foreground">
          {gmail
            ? `${gmail.email || "Gmail"} — the folders below live in this mailbox.`
            : "Press Gmail to link it, or open Other email for Outlook, AOL, Yahoo and other IMAP servers."}
        </p>
      ) : null}
      {accounts.filter((account) => account.connectionStatus !== "connected").map((account) => (
        <p
          key={account.source}
          role={account.connectionStatus === "reconnect_required" ? "alert" : "status"}
          className={`mt-2 text-xs ${account.connectionStatus === "reconnect_required" ? "text-destructive" : "text-muted-foreground"}`}
        >
          {account.connectionStatus === "reconnect_required"
            ? `${account.label} credentials were rejected. Reconnect this mailbox; other connected accounts remain available.`
            : `${account.label} is temporarily unavailable. Its folder settings are preserved; use Retry to check again.`}
        </p>
      ))}
      {note ? (
        <div className="mt-1 max-w-xl text-[12px] text-[#3F5B4A]">
          <p>{note}</p>
          {setupUri ? (
            <p className="mt-0.5 break-all font-mono text-[11px] text-muted-foreground">
              {setupUri}
            </p>
          ) : null}
        </div>
      ) : null}

      {allowRestore ? (
        <div className="mt-8 max-w-xl border-t border-border/60 pt-5">
          <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Returning to Triage
          </p>
          <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
            Restore a saved workspace by verifying the Google or Microsoft account previously
            connected to it. This checks account identity only and won’t replace mailbox access.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {[
              { source: "gmail", label: "Restore with Google" },
              { source: "outlook", label: "Restore with Microsoft" },
            ].map((item) => (
              <button
                key={item.source}
                type="button"
                onClick={() => restore(item.source)}
                disabled={checking.startsWith("restore:")}
                className="inline-flex items-center rounded-full border border-border px-4 py-2 text-[12px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground disabled:opacity-50"
              >
                {checking === `restore:${item.source}` ? "Opening provider…" : item.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {origin && (!gmail || !outlook) ? (
        <div className="mt-3 max-w-xl rounded-xl border border-dashed border-border/70 px-3.5 py-3">
          <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Authorized redirect URI
          </p>
          {!gmail ? (
            <p className="mt-1 break-all font-mono text-[11px]">{origin}/api/oauth/gmail/callback</p>
          ) : null}
          {!outlook ? (
            <p className="mt-0.5 break-all font-mono text-[11px]">
              {origin}/api/oauth/outlook/callback
            </p>
          ) : null}
          <p className="mt-1 break-all font-mono text-[10px] text-muted-foreground">
            GOOGLE_OAUTH_CLIENT_ID · GOOGLE_OAUTH_CLIENT_SECRET · MICROSOFT_OAUTH_CLIENT_ID ·
            MICROSOFT_OAUTH_CLIENT_SECRET
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            Add the URI above to your own Google or Microsoft OAuth app, and its client ID and
            secret on the Secrets page — then each visitor signs in to their own mailbox.
          </p>
        </div>
      ) : null}

      <ImapConnectDialog
        open={imap.open}
        preset={imap.preset}
        repairAccount={imap.repairAccount}
        onClose={() => setImap({ open: false, preset: "yahoo", repairAccount: null })}
        onConnected={connected}
      />
    </section>
  );
}