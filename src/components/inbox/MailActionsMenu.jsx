import { ExternalLink, MailOpen, MoreHorizontal, Reply } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export default function MailActionsMenu({ webLink, onOpenDetail, onReply }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label="More actions"
          className="h-8 w-8 rounded-full border-border/80 p-0 text-muted-foreground hover:text-foreground"
        >
          <MoreHorizontal className="h-4 w-4" strokeWidth={1.75} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem onSelect={onReply} className="text-[13px]">
          <Reply className="mr-2 h-3.5 w-3.5" strokeWidth={1.75} />
          Write a reply
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onOpenDetail} className="text-[13px]">
          <MailOpen className="mr-2 h-3.5 w-3.5" strokeWidth={1.75} />
          Read full email
        </DropdownMenuItem>
        {webLink ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => window.open(webLink, "_blank", "noopener,noreferrer")}
              className="text-[13px]"
            >
              <ExternalLink className="mr-2 h-3.5 w-3.5" strokeWidth={1.75} />
              Open in mail
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}