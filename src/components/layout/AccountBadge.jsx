export default function AccountBadge({ account }) {
  const connected = Boolean(account?.connected);
  const email = account?.account?.email;

  return (
    <div className="rounded-2xl border border-border/70 bg-card p-4">
      <div className="flex items-center gap-2">
        <span
          className="h-1.5 w-1.5 rounded-full"
          style={{ backgroundColor: connected ? "#3F5B4A" : "#B4512F" }}
        />
        <span className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Outlook</span>
      </div>
      <p className="mt-2 truncate text-sm font-medium">
        {connected ? account?.account?.name || "Connected" : "Not connected"}
      </p>
      <p className="mt-1 truncate text-xs leading-relaxed text-muted-foreground">
        {connected ? email || "Microsoft account linked" : "Link your Microsoft account to begin."}
      </p>
    </div>
  );
}