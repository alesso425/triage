import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, Pencil, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { getFolders, renameFolder } from "@/lib/server-fns";

export const Route = createFileRoute("/_authed/folders/")({
  component: FoldersPage,
  head: () => ({ meta: [{ title: "Folders — Triage" }] }),
});

function FoldersPage() {
  const [accounts, setAccounts] = useState([]);
  const [folders, setFolders] = useState([]);
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const data = await getFolders();
    setAccounts(data.accounts);
    setFolders(data.folders);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const startEdit = (folder) => {
    setEditing(folder.id);
    setDraft(folder.name);
  };

  const save = async (folder) => {
    const name = draft.trim();
    if (!name || name === folder.name) {
      setEditing(null);
      return;
    }
    setSaving(true);
    try {
      await renameFolder({ data: { id: folder.id, name } });
      setEditing(null);
      await load();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="font-display text-[42px] leading-none tracking-tight md:text-[52px]">Folders</h1>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">
        Open any folder to read it as its own inbox, or rename one — the name changes in Gmail too.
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
                <li key={folder.id} className="flex items-center gap-3 py-3.5">
                  {editing === folder.id ? (
                    <>
                      <Input
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") save(folder);
                          if (event.key === "Escape") setEditing(null);
                        }}
                        autoFocus
                        className="h-9 flex-1 rounded-lg border-border/70 bg-card text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => save(folder)}
                        disabled={saving}
                        aria-label="Save name"
                        className="rounded-full p-1.5 text-[#3F5B4A] transition-colors hover:bg-secondary disabled:opacity-50"
                      >
                        <Check className="h-4 w-4" strokeWidth={2.5} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditing(null)}
                        aria-label="Cancel rename"
                        className="rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                      >
                        <X className="h-4 w-4" strokeWidth={2} />
                      </button>
                    </>
                  ) : (
                    <>
                      <Link
                        to="/folders/$folderId"
                        params={{ folderId: folder.id }}
                        className="flex min-w-0 flex-1 items-center gap-2.5"
                      >
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: folder.tint }}
                        />
                        <span className="truncate font-display text-[19px] leading-none underline-offset-4 hover:underline">
                          {folder.name}
                        </span>
                      </Link>
                      <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                        {folder.count}
                      </span>
                      <button
                        type="button"
                        onClick={() => startEdit(folder)}
                        aria-label={`Rename ${folder.name}`}
                        className="shrink-0 rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                      >
                        <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                    </>
                  )}
                </li>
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