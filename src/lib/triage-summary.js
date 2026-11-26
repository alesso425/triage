// One line describing what a triage pass did, used for the phone alerts.
export function summaryFor(result) {
  if (result.needsSetup) return "Choose your folders in Setup Triage to start filing.";
  const parts = [];
  if (result.imported) {
    parts.push(`${result.imported} new message${result.imported === 1 ? "" : "s"}`);
  }
  if (result.filed) parts.push(`${result.filed} filed`);
  if (result.answered) parts.push(`${result.answered} answered`);
  if (!parts.length) parts.push("Nothing new — your inbox is clear");
  return parts.join(" · ");
}