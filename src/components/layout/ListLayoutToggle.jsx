import { LayoutGrid, List } from "lucide-react";
import { cn } from "@/lib/utils";

const OPTIONS = [
  { id: "list", label: "Classic list", icon: List },
  { id: "grid", label: "Grid", icon: LayoutGrid },
];

export default function ListLayoutToggle({ layout, onChange, label = "list" }) {
  return (
    <div
      role="group"
      aria-label={`${label} layout`}
      className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-border/70 bg-card p-0.5"
    >
      {OPTIONS.map((option) => {
        const Icon = option.icon;
        const active = layout === option.id;
        return (
          <button
            key={option.id}
            type="button"
            onClick={() => onChange(option.id)}
            aria-pressed={active}
            title={option.label}
            aria-label={`${option.label} layout`}
            className={cn(
              "grid h-7 w-7 place-items-center rounded-full transition-colors duration-200",
              active
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        );
      })}
    </div>
  );
}