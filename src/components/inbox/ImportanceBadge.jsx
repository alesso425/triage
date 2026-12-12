import { Flag } from "lucide-react";
import { cn } from "@/lib/utils";

export default function ImportanceBadge({ className }) {
  return (
    <span
      aria-label="Important"
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full bg-[#8A6A2F]/10 px-2 py-1 text-[10px] font-medium leading-none text-[#8A6A2F]",
        className
      )}
    >
      <Flag className="h-3 w-3" aria-hidden="true" strokeWidth={2} />
      Important
    </span>
  );
}
