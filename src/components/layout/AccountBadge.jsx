const TONES = { gmail: "#B4512F" };

export default function AccountBadge({ accounts = [] }) {
  const linked = accounts.filter((account) => account.source === "gmail");
  return (
    <div className="rounded-2xl border border-border/70 bg-card p-4">
      <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Mailboxes</p>
      {linked.length === 0 ? (
        <>
          <p className="mt-2 text-sm font-medium">None linked</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Link Outlook or Gmail to begin.
          </p>
        </>
      ) : (
        <ul className="mt-2.5 space-y-2.5">
          {linked.map((account) => (
            <li key={account.source} className="flex items-start gap-2">
              <span
                className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: TONES[account.source] || "#8A8A85" }}
              />
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 truncate text-sm font-medium leading-tight">
                  {account.label}
                  {account.primary ? (
                    <span className="rounded-full bg-secondary px-1.5 py-0.5 text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                      Focus
                    </span>
                  ) : null}
                </p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {account.email || "linked"}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}