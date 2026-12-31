import assert from "node:assert/strict";
import test from "node:test";
import {
  failedMoveBacklogQuery,
  recordsWithFailedMoves,
  unclassifiedBacklogQuery,
} from "../src/lib/automation-backlog.js";

test("the unclassified pass reads inbox mail the app has not sorted yet", () => {
  assert.deepEqual(unclassifiedBacklogQuery("gmail"), {
    source: "gmail",
    folder: "Inbox",
    classified: { $ne: true },
  });
});

test("the failed-move pass only asks for records that carry an error field", () => {
  const query = failedMoveBacklogQuery("outlook");
  assert.deepEqual(query, {
    source: "outlook",
    folder: "Inbox",
    automation_error: { $exists: true },
  });
  // `$ne: ""` also matches records where the field was never written, which is
  // every inbox message, so it cannot be used to find failed moves.
  assert.notDeepEqual(query.automation_error, { $ne: "" });
});

test("records without a real error are not retried", () => {
  const records = [
    { id: "one", automation_error: "Gmail 503: unavailable" },
    { id: "two", automation_error: "" },
    { id: "three" },
    { id: "four", automation_error: "   " },
  ];
  assert.deepEqual(
    recordsWithFailedMoves(records).map((record) => record.id),
    ["one"]
  );
});