import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const PAGE_SIZES = [20, 50, 100];

// Numbers to show: the ends, the current page and its neighbours, with a gap
// marker wherever a run of pages is skipped.
function pageWindow(current, total) {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);

  const keep = new Set([1, total, current - 1, current, current + 1]);
  if (current <= 3) [2, 3, 4].forEach((value) => keep.add(value));
  if (current >= total - 2) [total - 1, total - 2, total - 3].forEach((value) => keep.add(value));

  const pages = [...keep].filter((value) => value >= 1 && value <= total).sort((a, b) => a - b);
  const out = [];
  pages.forEach((value, index) => {
    if (index > 0 && value - pages[index - 1] > 1) out.push(`gap-${index}`);
    out.push(value);
  });
  return out;
}

function PageButton({ children, active, disabled, onClick, label }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-current={active ? "page" : undefined}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex h-8 min-w-8 shrink-0 items-center justify-center rounded-lg px-2 font-mono text-[11px] transition-colors duration-200",
        active
          ? "bg-foreground text-background"
          : "text-muted-foreground hover:bg-secondary hover:text-foreground",
        disabled && "pointer-events-none opacity-35"
      )}
    >
      {children}
    </button>
  );
}

export default function InboxPagination({ page, pageCount, pageSize, total, onPage, onPageSize }) {
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);

  return (
    <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-border/60 pt-5">
      <p className="font-mono text-[11px] text-muted-foreground">
        {first}–{last} of {total}
      </p>

      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-muted-foreground">Per page</span>
          <Select
            value={String(pageSize)}
            onValueChange={(value) => onPageSize(Number(value))}
          >
            <SelectTrigger className="h-8 w-[74px] rounded-lg text-[12px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAGE_SIZES.map((size) => (
                <SelectItem key={size} value={String(size)} className="text-[12px]">
                  {size}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {pageCount > 1 ? (
          <div className="-mx-1 flex max-w-[60vw] items-center gap-0.5 overflow-x-auto px-1 py-0.5 sm:max-w-none">
            <PageButton
              label="Previous page"
              disabled={page <= 1}
              onClick={() => onPage(page - 1)}
            >
              <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
            </PageButton>

            {pageWindow(page, pageCount).map((entry) =>
              typeof entry === "number" ? (
                <PageButton
                  key={entry}
                  label={`Page ${entry}`}
                  active={entry === page}
                  onClick={() => onPage(entry)}
                >
                  {entry}
                </PageButton>
              ) : (
                <span
                  key={entry}
                  className="shrink-0 px-1 font-mono text-[11px] text-muted-foreground/60"
                >
                  …
                </span>
              )
            )}

            <PageButton
              label="Next page"
              disabled={page >= pageCount}
              onClick={() => onPage(page + 1)}
            >
              <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            </PageButton>
          </div>
        ) : null}
      </div>
    </div>
  );
}