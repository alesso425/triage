const GMAIL_TONE = "#B4512F";

export default function MailboxOptions({ account }) {
  const connected = Boolean(account?.email);

  return (
    <section className="mt-8">
      <div className="flex flex-wrap gap-2">
        <div className="inline-flex items-center gap-2 rounded-full border border-foreground/25 bg-card px-4 py-2 text-[13px]">
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: GMAIL_TONE }}
          />
          Gmail
          <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
            {connected ? "connected" : "not connected"}
          </span>
        </div>
        <div className="inline-flex items-center gap-2 rounded-full border border-dashed border-border px-4 py-2 text-[13px] text-muted-foreground">
          <span className="h-1.5 w-1.5 rounded-full bg-border" />
          Other email
          <span className="font-mono text-[10px] uppercase tracking-[0.1em]">not yet</span>
        </div>
      </div>

      <p className="mt-2.5 max-w-xl text-[12px] leading-relaxed text-muted-foreground">
        {connected
          ? `${account.email} — the folders below live in this mailbox.`
          : "Approve the Google connection in your Base44 chat, then reload this page."}
      </p>
      <p className="mt-1 max-w-xl text-[12px] leading-relaxed text-muted-foreground">
        Outlook, iCloud and Yahoo aren’t supported yet — Gmail is the only mailbox Triage can file.
      </p>
    </section>
  );
}