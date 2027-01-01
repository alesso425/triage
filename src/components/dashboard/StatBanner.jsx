import { Link } from "@tanstack/react-router";

export default function StatBanner({ stats }) {
  const items = [
    { label: "Need reply", value: stats.replies, search: { segment: "reply", quickFilter: "all" } },
    { label: "Important", value: stats.important ?? stats.tracked, to: "/", hash: "important" },
    { label: "Unread", value: stats.unread, search: { segment: "all", quickFilter: "unread" } },
    { label: "Unsorted", value: stats.unsorted, search: { segment: "unsorted", quickFilter: "all" } },
  ];

  return (
    <div className="mt-8 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {items.map((item) => (
        <Link
          key={item.label}
          to={item.to || "/inbox"}
          search={item.search}
          hash={item.hash}
          className="flex items-baseline gap-2 rounded-xl border border-border/70 bg-card px-4 py-3 transition-colors hover:border-foreground/30"
        >
          <span className="font-display text-[22px] leading-none tracking-tight">{item.value}</span>
          <span className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
            {item.label}
          </span>
        </Link>
      ))}
    </div>
  );
}