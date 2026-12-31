// The backlog pass retries two separate things: messages the app never
// classified, and messages whose last provider move failed.
//
// `$ne: ""` is not usable for the second one: it also matches every record where
// the field was never written at all, which is nearly the whole inbox. That made
// the pass re-run rules over arbitrary inbox mail instead of retrying failures.
export function unclassifiedBacklogQuery(source) {
  return { source, folder: "Inbox", classified: { $ne: true } };
}

export function failedMoveBacklogQuery(source) {
  return { source, folder: "Inbox", automation_error: { $exists: true } };
}

export function recordsWithFailedMoves(records) {
  return records.filter((record) => String(record.automation_error || "").trim());
}