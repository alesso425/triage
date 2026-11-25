import { FolderInput } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export default function MoveToFolderMenu({ folders = [], current, busy, onSelect }) {
  const choices = folders.filter((folder) => folder.name !== current);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          className="h-8 rounded-full border-border/80 px-3 text-[11px] font-normal text-muted-foreground hover:text-foreground"
        >
          <FolderInput className="mr-1.5 h-3 w-3" strokeWidth={2} />
          {busy ? "Moving…" : "Move to folder"}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-72 w-60 overflow-y-auto">
        <DropdownMenuLabel className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          Move to
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {choices.length === 0 ? (
          <DropdownMenuItem disabled className="text-[13px]">
            No other folders yet
          </DropdownMenuItem>
        ) : (
          choices.map((folder) => (
            <DropdownMenuItem
              key={folder.name}
              onSelect={() => onSelect(folder.name)}
              className="text-[13px]"
            >
              <span
                className="mr-2 h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: folder.tint }}
              />
              <span className="truncate">{folder.name}</span>
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}