export default function FolderGlance({ folders }) {
  const max = Math.max(...folders.map((f) => f.count), 1);

  return (
    <section>
      <h2 className="font-display text-[26px] leading-none">Where mail lands</h2>
      <p className="mt-2 text-[13px] text-muted-foreground">Folders this month.</p>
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