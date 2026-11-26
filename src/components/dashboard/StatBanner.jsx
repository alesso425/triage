import { cn } from "@/lib/utils";

// A single quiet line of figures: the same totals as the old strip, without
// taking over the top of the page.
export default function StatBanner({ stats }) {
  const items = [
    { label: "Need reply", value: stats.replies },
    { label: "Tracking", value: stats.tracked },
    { label: "Filed", value: stats.filed },
    { label: "Total", value: stats.total },
  ];

  return (
    <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-border/70 bg-card px-5 py-3">
      {items.map((item, index) => (
        <div
          key={item.label}
          className={cn(
            "flex items-baseline gap-2",
            index > 0 && "sm:border-l sm:border-border/60 sm:pl-5"
          )}
        >
          <span className="font-display text-[22px] leading-none tracking-tight">{item.value}</span>
          <span className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
            {item.label}
          </span>
        </div>
      ))}
    </div>
  );
}