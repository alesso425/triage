export default function StatStrip({ items }) {
  return (
    <div className="mt-8 grid grid-cols-1 divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/60 bg-card sm:grid-cols-3 sm:divide-x sm:divide-y-0">
      {items.map((stat) => (
        <div key={stat.label} className="px-6 py-5">
          <p className="font-display text-[38px] leading-none tracking-tight">{stat.value}</p>
          <p className="mt-2 text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
            {stat.label}
          </p>
          {stat.note ? (
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground/80">{stat.note}</p>
          ) : null}
        </div>
      ))}
    </div>
  );
}