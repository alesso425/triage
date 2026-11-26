import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import ConnectDialog from "@/components/setup/ConnectDialog";
import ImapConnectDialog from "@/components/setup/ImapConnectDialog";
import { checkMailbox } from "@/lib/server-fns";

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

export default function MailboxOptions({ accounts = [], onChanged }) {
  const [checking, setChecking] = useState("");
  const [prompt, setPrompt] = useState(null);
  const [imap, setImap] = useState({ open: false, preset: "yahoo" });
  const [note, setNote] = useState("");

  const gmail = accounts.find((account) => account.source === "gmail");
  const outlook = accounts.find((account) => account.source === "outlook");
  const imapAccounts = accounts.filter((account) => account.source.startsWith("imap:"));

  const scrollTo = (source) => {
    const target = document.getElementById(`mailbox-${source}`);
    if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const connected = async (result) => {
    setImap({ open: false, preset: "yahoo" });
    setNote(`${result.label} is linked — choose the folders Triage may use below.`);
    await onChanged?.(result);
    scrollTo(result.source);
  };

  const connect = async (source) => {
    if (IMAP_SOURCES.has(source)) {
      setImap({ open: true, preset: source === "imap" ? "custom" : source });
      return;
    }
    setChecking(source);
    setNote("");
    try {
      const result = await checkMailbox({ data: { source } });
      if (!result.connected) {
        setPrompt({ source, kind: "approval" });
        return;
      }
      setNote(`${result.email || "Connected"} — choose this mailbox’s folders below.`);
      const target = document.getElementById(`mailbox-${source}`);
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
    } finally {
      setChecking("");
    }
  };

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => connect("gmail")}
          disabled={checking === "gmail"}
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
            {checking === "gmail" ? "checking" : gmail ? "connected" : "connect"}
          </span>
        </button>

        {outlook ? (
          <button
            type="button"
            onClick={() => connect("outlook")}
            disabled={checking === "outlook"}
            className="inline-flex items-center gap-2 rounded-full border border-foreground/25 bg-card px-4 py-2 text-[13px] transition-colors hover:border-foreground/50"
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: OUTLOOK_TONE }}
            />
            Outlook
            <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
              {checking === "outlook" ? "checking" : "connected"}
            </span>
          </button>
        ) : null}

        {imapAccounts.map((account) => (
          <button
            key={account.source}
            type="button"
            onClick={() => scrollTo(account.source)}
            className="inline-flex items-center gap-2 rounded-full border border-foreground/25 bg-card px-4 py-2 text-[13px] transition-colors hover:border-foreground/50"
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: IMAP_TONE }} />
            {account.label}
            <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
              connected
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
        {gmail
          ? `${gmail.email || "Gmail"} — the folders below live in this mailbox.`
          : "Press Gmail to check the connection, or open Other email for Outlook, AOL, Yahoo and other IMAP servers."}
      </p>
      {note ? <p className="mt-1 text-[12px] text-[#3F5B4A]">{note}</p> : null}

      <ConnectDialog prompt={prompt} onClose={() => setPrompt(null)} />
      <ImapConnectDialog
        open={imap.open}
        preset={imap.preset}
        onClose={() => setImap({ open: false, preset: "yahoo" })}
        onConnected={connected}
      />
    </section>
  );
}