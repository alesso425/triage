import { Folder } from "lucide-react";

export default function FolderChip({ name }) {
  if (!name) return null;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-card px-2.5 py-1 text-[11px] leading-none text-muted-foreground">
      <Folder className="h-3 w-3" strokeWidth={1.75} />
      {name}
    </span>
  );
}