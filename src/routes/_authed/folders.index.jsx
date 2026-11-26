import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import FolderRow from "@/components/folders/FolderRow";
import { getFolders } from "@/lib/server-fns";

export const Route = createFileRoute("/_authed/folders/")({
  component: FoldersPage,
  head: () => ({ meta: [{ title: "Folders — Triage" }] }),
});

function FoldersPage() {
  const [accounts, setAccounts] = useState([]);
  const [folders, setFolders] = useState([]);
  const [mailbox, setMailbox] = useState({ label: "Gmail" });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const data = await getFolders();
    setAccounts(data.accounts);
    setFolders(data.folders);
    setMailbox(data.mailbox || { label: "Gmail" });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex items-start justify-between gap-4">
        <h1 className="font-display text-[42px] leading-none tracking-tight md:text-[52px]">
          Folders
        </h1>
        <button
          type="button"
          onClick={refresh}
          disabled={refreshing}
          className="mt-1.5 inline-flex shrink-0 items-center gap-2 rounded-full border border-border/70 bg-card px-3.5 py-2 text-xs text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
        >
          <RefreshCw
            className={cn("h-3.5 w-3.5", refreshing && "animate-spin")}
            strokeWidth={2}
          />
          {refreshing ? "Refreshing" : "Refresh"}
        </button>
      </div>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
        Open any folder to read it as its own inbox, or rename one — the name changes in{" "}
        {mailbox.label} too.
      </p>
      <Link
        to="/setup"
        className="mt-4 inline-flex items-center gap-1.5 text-[12px] text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground"
      >
        Change which folders Triage uses
      </Link>

      {accounts.map((account) => {
        const owned = folders.filter((folder) => folder.source === account.source);
        return (
          <section key={account.source} className="mt-10">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="font-display text-[24px] leading-none">{account.label}</h2>
              <span className="truncate font-mono text-[11px] text-muted-foreground">
                {account.email}
              </span>
            </div>

            <ul className="mt-4 divide-y divide-border/60 border-y border-border/60">
              {owned.map((folder) => (
                <FolderRow key={folder.id} folder={folder} onRenamed={load} />
              ))}
              {owned.length === 0 ? (
                <li className="py-8 text-center text-[13px] text-muted-foreground">
                  No folders chosen for this mailbox yet.
                </li>
              ) : null}
            </ul>
          </section>
        );
      })}

      {folders.length === 0 && accounts.length > 0 ? (
        <p className="mt-8 text-sm text-muted-foreground">
          Folders appear once you choose them in the setup screen.
        </p>
      ) : null}
    </div>
  );
}