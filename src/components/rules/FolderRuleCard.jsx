import { Link } from "@tanstack/react-router";

export default function FolderRuleCard({ folder }) {
  const rules = folder.rules ?? [];

  return (
    <li className="h-full">
      <Link
        to="/rules/$folderId"
        params={{ folderId: folder.id }}
        className="flex h-full flex-col rounded-2xl border border-border/70 bg-card p-4 transition-colors duration-200 hover:border-foreground/30"
      >
        <div className="flex items-center gap-2">
          <span
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: folder.tint }}
          />
          <span className="truncate font-display text-[20px] leading-none">{folder.name}</span>
        </div>
        <p className="mt-2.5 text-[10px] uppercase tracking-[0.14em] text-muted-foreground/80">
          {rules.length === 0
            ? "No rules"
            : `${rules.length} ${rules.length === 1 ? "rule" : "rules"}`}
        </p>
        {rules.length ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {rules.slice(0, 6).map((rule) => (
              <span
                key={rule.id}
                className="max-w-full truncate rounded-full border border-border/70 px-2 py-0.5 text-[11px] leading-tight text-muted-foreground"
              >
                {rule.match_value}
              </span>
            ))}
            {rules.length > 6 ? (
              <span className="px-1 py-0.5 text-[11px] text-muted-foreground">
                +{rules.length - 6}
              </span>
            ) : null}
          </div>
        ) : (
          <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
            Open to add the first rule.
          </p>
        )}
      </Link>
    </li>
  );
}