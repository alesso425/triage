import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Check, Pencil, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { renameFolder, setFocusedMailbox } from "@/lib/server-fns";

export default function FolderRow({ folder, layout = "list", onRenamed }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(folder.name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const startEdit = () => {
    setDraft(folder.name);
    setEditing(true);
  };

  const openRules = async (event) => {
    event.preventDefault();
    setError("");
    try {
      await setFocusedMailbox({ data: { source: folder.source } });
      window.location.assign("/rules");
    } catch (problem) {
      setError(problem?.message || "Couldn’t open this mailbox’s rules.");
    }
  };

  const save = async () => {
    const name = draft.trim();
    if (!name || name === folder.name) {
      setEditing(false);
      return;
    }
    setSaving(true);
    setError("");
    try {
      await renameFolder({ data: { id: folder.id, name } });
      setEditing(false);
      await onRenamed();
    } catch (problem) {
      setError(problem?.message || "Couldn’t rename this folder.");
    } finally {
      setSaving(false);
    }
  };

  const rules = folder.rules ?? [];

  return (
    <li
      className={cn(
        layout === "grid"
          ? "rounded-2xl border border-border/60 bg-card p-4"
          : "py-3.5"
      )}
    >
      <div className="flex items-center gap-3">
        {editing ? (
          <>
            <Input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") save();
                if (event.key === "Escape") setEditing(false);
              }}
              autoFocus
              aria-label={`New name for ${folder.name}`}
              placeholder="Folder name"
              className="h-9 flex-1 rounded-lg border-border/70 bg-card text-sm"
            />
            <button
              type="button"
              onClick={save}
              disabled={saving}
              aria-label="Save name"
              className="rounded-full p-1.5 text-[#3F5B4A] transition-colors hover:bg-secondary disabled:opacity-50"
            >
              <Check className="h-4 w-4" strokeWidth={2.5} />
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              aria-label="Cancel rename"
              className="rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <X className="h-4 w-4" strokeWidth={2} />
            </button>
            <Link
              to="/rules"
              onClick={openRules}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border/70 bg-card px-2.5 py-1.5 text-[11px] leading-none text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
            >
              Rules
              <ArrowUpRight className="h-3 w-3" strokeWidth={2} />
            </Link>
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
            {folder.system ? (
              <span className="shrink-0 text-[10px] uppercase tracking-[0.12em] text-muted-foreground/70">
                System
              </span>
            ) : (
              <button
                type="button"
                onClick={startEdit}
                aria-label={`Rename ${folder.name}`}
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border/70 bg-card px-2.5 py-1 text-[11px] leading-none text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
              >
                <Pencil className="h-3 w-3" strokeWidth={1.75} />
                Rename
              </button>
            )}
          </>
        )}
      </div>

      {error ? (
        <p role="alert" className="mt-2 pl-4 text-xs leading-relaxed text-destructive">
          {error}
        </p>
      ) : null}

      <div className="mt-2 flex flex-wrap items-center gap-1.5 pl-4">
        <span className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground/70">
          {rules.length === 0
            ? "No rules"
            : `${rules.length} ${rules.length === 1 ? "rule" : "rules"}`}
        </span>
        {rules.map((rule) => (
          <Link
            key={rule.id}
            to="/rules"
            onClick={openRules}
            className="rounded-full border border-border/70 bg-card px-2 py-0.5 text-[11px] leading-tight text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
          >
            {rule.match_value}
          </Link>
        ))}
      </div>
    </li>
  );
}