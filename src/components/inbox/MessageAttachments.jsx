import { Paperclip } from "lucide-react";

function formatSize(bytes) {
  const value = Number(bytes || 0);
  if (!value) return "";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export default function MessageAttachments({ items = [] }) {
  return (
    <section>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
          Attachments
        </h3>
        {items.length ? (
          <span className="font-mono text-[10px] text-muted-foreground">{items.length}</span>
        ) : null}
      </div>

      {items.length === 0 ? (
        <p className="mt-2 text-[12px] text-muted-foreground">No attachments in this email.</p>
      ) : (
        <ul className="mt-3 divide-y divide-border/60 border-y border-border/60">
          {items.map((item, index) => (
            <li key={`${item.name}-${index}`} className="flex items-center gap-3 py-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-card">
                <Paperclip className="h-3.5 w-3.5 text-muted-foreground" strokeWidth={1.75} />
              </span>
              <span className="min-w-0 flex-1 truncate text-[13px] text-foreground/90">
                {item.name}
              </span>
              <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                {formatSize(item.size)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}