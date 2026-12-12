import assert from "node:assert/strict";
import test from "node:test";
import {
  gmailFilterPayload,
  outlookRuleConditions,
  ruleMatchesSource,
  rulesForSource,
} from "../src/lib/mailbox-rules.js";

test("mailbox rules only match their own source", () => {
  assert.equal(ruleMatchesSource({ source: "gmail" }, "gmail"), true);
  assert.equal(ruleMatchesSource({ source: "gmail" }, "outlook"), false);
});

test("rules without a source retain legacy cross-mailbox behavior", () => {
  assert.equal(ruleMatchesSource({ target_folder: "Receipts" }, "imap:account-1"), true);
});

test("mailbox-specific rules override matching legacy shared rules", () => {
  const legacy = { match_value: "vendor", target_folder: "Receipts", enabled: true };
  const scoped = {
    ...legacy,
    source: "gmail",
    enabled: false,
  };
  assert.deepEqual(rulesForSource([legacy, scoped], "gmail"), [scoped]);
  assert.deepEqual(rulesForSource([legacy, scoped], "outlook"), [legacy]);
});

test("Gmail filters move matching messages into the selected label", () => {
  assert.deepEqual(gmailFilterPayload('from "vendor"', "Label_1"), {
    criteria: { query: '"from \\"vendor\\""' },
    action: { addLabelIds: ["Label_1"], removeLabelIds: ["INBOX"] },
  });
});

test("Outlook native rules cover sender and body or subject matches", () => {
  assert.deepEqual(outlookRuleConditions("vendor"), [
    { bodyOrSubjectContains: ["vendor"] },
    { senderContains: ["vendor"] },
  ]);
});
