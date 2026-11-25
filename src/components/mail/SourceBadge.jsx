const TONES = {
  outlook: { label: "Outlook", color: "#5B6B8A" },
  gmail: { label: "Gmail", color: "#B4512F" },
};

export default function SourceBadge({ source }) {
  const tone = TONES[source] || TONES.outlook;
  return (
    <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
      <span className="h-1 w-1 rounded-full" style={{ backgroundColor: tone.color }} />
      {tone.label}
    </span>
  );
}