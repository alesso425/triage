import { useState } from "react";
import { Check, Plus, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const SYSTEM_FOLDERS = new Set([
  "inbox",
  "drafts",
  "sent items",
  "sent",
  "deleted items",
  "trash",
  "junk email",
  "spam",
  "outbox",
  "archive",
  "all mail",
  "important",
  "starred",
  "conversation history",
  "sync issues",
  "notes",
  "rss feeds",
  "clutter",
  "conflicts",
  "snoozed",
  "scheduled",
  "chats",
]);

export default function AccountFolderPicker({ account, value, onChange, disabled = false }) {
  const [custom, setCustom] = useState("");
  const folders = account.existing.filter(
    (folder) => folder.name && !SYSTEM_FOLDERS.has(folder.name.toLowerCase())
  );

  const toggle = (id) =>
    onChange({
      ...value,
      existing: value.existing.includes(id)
        ? value.existing.filter((current) => current !== id)
        : [...value.existing, id],
    });

  const addCustom = () => {
    const name = custom.trim();
    if (!name) return;
    onChange({
      ...value,
      newFolders: value.newFolders.some((item) => item.toLowerCase() === name.toLowerCase())
        ? value.newFolders
        : [...value.newFolders, name],
    });
    setCustom("");
  };

  const openSuggestions = account.suggestions.filter(
    (name) => !value.newFolders.some((item) => item.toLowerCase() === name.toLowerCase())
  );

  // "Visible" is the list shown right here, so this never reaches a folder the
  // visitor can't see.
  const visibleIds = folders.map((folder) => folder.id);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => value.existing.includes(id));
  const selectVisible = () =>
    onChange({ ...value, existing: [...new Set([...value.existing, ...visibleIds])] });

  return (
    <section className="mt-10">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-[24px] leading-none">{account.label}</h2>
        <span className="truncate font-mono text-[11px] text-muted-foreground">
          {account.email}
        </span>
      </div>

      {account.connectionStatus === "reconnect_required" ? (
        <p role="alert" className="mt-2 text-xs text-destructive">Reconnect this mailbox to change its folder selection.</p>
      ) : account.connectionStatus === "temporarily_unavailable" ? (
        <p role="status" className="mt-2 text-xs text-muted-foreground">Folder settings are saved and will be available when this mailbox responds again.</p>
      ) : null}

      <div className="mt-2 flex items-baseline justify-between gap-3">
        <p className="text-[12px] uppercase tracking-[0.14em] text-muted-foreground">
          Already in this mailbox
        </p>
        {folders.length > 0 ? (
          <button
            type="button"
            disabled={disabled || allVisibleSelected}
            onClick={selectVisible}
            className="shrink-0 text-[11px] text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground disabled:opacity-40"
          >
            Select visible folders
          </button>
        ) : null}
      </div>
      <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
        {folders.map((folder) => {
          const active = value.existing.includes(folder.id);
          return (
            <button
              key={folder.id}
              type="button"
              disabled={disabled}
              onClick={() => toggle(folder.id)}
              className={cn(
                "flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors duration-200",
                active
                  ? "border-foreground bg-foreground text-background"
                  : "border-border/70 bg-card hover:border-foreground/30"
              )}
            >
              <span
                className={cn(
                  "grid h-4 w-4 shrink-0 place-items-center rounded-[5px] border",
                  active ? "border-background/60 bg-background/15" : "border-border"
                )}
              >
                {active ? <Check className="h-3 w-3" strokeWidth={3} /> : null}
              </span>
              <span className="min-w-0 flex-1 truncate text-[13px]">{folder.name}</span>
              <span
                className={cn(
                  "shrink-0 font-mono text-[10px]",
                  active ? "text-background/70" : "text-muted-foreground"
                )}
              >
                {folder.count}
              </span>
            </button>
          );
        })}
        {folders.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">
            No custom folders here yet — create some below.
          </p>
        ) : null}
      </div>

      <p className="mt-6 text-[12px] uppercase tracking-[0.14em] text-muted-foreground">
        New folders to create
      </p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {value.newFolders.map((name) => (
          <span
            key={name}
            className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card py-1.5 pl-3 pr-1.5 text-[13px]"
          >
            {name}
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onChange({
                  ...value,
                  newFolders: value.newFolders.filter((item) => item !== name),
                })
              }
              aria-label={`Remove ${name}`}
              className="grid h-5 w-5 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <X className="h-3 w-3" strokeWidth={2.5} />
            </button>
          </span>
        ))}
        {value.newFolders.length === 0 ? (
          <span className="text-[13px] text-muted-foreground">None for this mailbox.</span>
        ) : null}
      </div>

      {openSuggestions.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {openSuggestions.map((name) => (
            <button
              key={name}
              type="button"
              disabled={disabled}
              onClick={() => onChange({ ...value, newFolders: [...value.newFolders, name] })}
              className="rounded-full border border-dashed border-border px-3 py-1.5 text-[12px] text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground"
            >
              + {name}
            </button>
          ))}
        </div>
      ) : null}

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <Input
          disabled={disabled}
          value={custom}
          onChange={(event) => setCustom(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") addCustom();
          }}
          placeholder={`Name a folder for ${account.label}`}
          className="h-11 rounded-xl border-border/70 bg-card text-sm"
        />
        <button
          type="button"
          disabled={disabled}
          onClick={addCustom}
          className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-border/70 px-4 text-sm transition-colors hover:border-foreground/40"
        >
          <Plus className="h-4 w-4" strokeWidth={2} />
          Add
        </button>
      </div>
    </section>
  );
}