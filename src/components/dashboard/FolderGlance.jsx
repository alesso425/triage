export default function FolderGlance({ folders }) {
  if (folders.length === 0) {
    return (
      <section>
        <h2 className="font-display text-[26px] leading-none">Where mail lands</h2>
        <p className="mt-2 text-[13px] text-muted-foreground">Busiest folders first.</p>
        <p className="mt-4 rounded-2xl border border-dashed border-border px-4 py-8 text-center text-[13px] text-muted-foreground">
          Nothing filed yet.
        </p>
      </section>
    );
  }

  const max = Math.max(...folders.map((folder) => folder.count), 1);

  return (
    <section>
      <h2 className="font-display text-[26px] leading-none">Where mail lands</h2>
      <p className="mt-2 text-[13px] text-muted-foreground">Busiest folders first.</p>
      <ul className="mt-4 space-y-3.5">
        {folders.map((folder) => (
          <li key={folder.name}>
            <div className="flex items-baseline justify-between">
              <span className="flex items-center gap-2 text-[13px]">
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: folder.tint }}
                />
                {folder.name}
              </span>
              <span className="font-mono text-[11px] text-muted-foreground">{folder.count}</span>
            </div>
            <div className="mt-2 h-[3px] overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${Math.max((folder.count / max) * 100, 4)}%`,
                  backgroundColor: folder.tint,
                  opacity: 0.75,
                }}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}