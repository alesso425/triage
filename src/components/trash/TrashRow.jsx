import { RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { receivedLabel } from "@/lib/format-date";

export default function TrashRow({ item, layout = "list", busy, onRestore }) {
  return (
    <li
      className={cn(
        "flex items-start gap-4",
        layout === "grid"
          ? "rounded-2xl border border-border/60 bg-card p-4"
          : "border-b border-border/60 py-4"
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-3">
          <p className="truncate text-sm font-medium">{item.from_name || item.from_email}</p>
          <span className="ml-auto shrink-0 font-mono text-[11px] text-muted-foreground">
            {receivedLabel(item.trashed_at)}
          </span>
        </div>
        <p className="mt-0.5 truncate text-sm text-foreground/85">{item.subject}</p>
        <p className="mt-1 truncate text-[13px] text-muted-foreground">
          {item.summary || item.preview}
        </p>
      </div>
      <button
        type="button"
        onClick={() => onRestore(item)}
        disabled={busy}
        className="mt-1 flex shrink-0 items-center gap-1.5 rounded-lg border border-border/70 px-2.5 py-1.5 text-[11px] text-muted-foreground transition-colors duration-200 hover:border-foreground/30 hover:text-foreground disabled:opacity-50"
      >
        <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
        {busy ? "Putting back…" : "Put back"}
      </button>
    </li>
  );
}