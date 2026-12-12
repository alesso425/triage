import assert from "node:assert/strict";
import test from "node:test";
import {
  createClient,
  ensureImapFolderOn,
  imapInboxSearchOn,
  moveImapMessageOn,
  saveImapDraftOn,
  setImapMessageReadStateOn,
} from "../src/lib/imap.server.js";

test("IMAP folder creation surfaces provider errors when the folder is absent", async () => {
  const providerError = new Error("CREATE rejected");
  const client = {
    command: async (command) => {
      if (command.startsWith("CREATE")) throw providerError;
      return [];
    },
  };

  await assert.rejects(ensureImapFolderOn(client, "Receipts", []), providerError);
});

test("IMAP body search uses UID SEARCH TEXT and returns matching message metadata", async () => {
  const calls = [];
  const client = {
    command: async (command) => {
      calls.push(command);
      if (command === "UID SEARCH TEXT \"renewal notice\"") {
        return [{ text: "* SEARCH 55" }];
      }
      if (command.startsWith("UID FETCH")) {
        return [
          {
            text: '* 1 FETCH (UID 55 FLAGS (\\Seen) INTERNALDATE "11-Dec-2026 10:00:00 -0500")',
            literals: [""],
          },
        ];
      }
      return [];
    },
  };
  const results = await imapInboxSearchOn(client, "renewal notice");
  assert.ok(calls.includes('SELECT "INBOX"'));
  assert.ok(calls.includes('UID SEARCH TEXT "renewal notice"'));
  assert.equal(results[0].uid, "55");
  assert.equal(results[0].is_read, true);
});

test("IMAP read-state changes resolve the message in its folder and set or clear Seen", async () => {
  const calls = [];
  const client = {
    command: async (command) => {
      calls.push(command);
      if (command.startsWith("UID SEARCH HEADER")) return [{ text: "* SEARCH 42" }];
      return [];
    },
  };

  await setImapMessageReadStateOn(client, "Projects/Current", "12", "message@example.test", false);
  assert.ok(calls.includes('SELECT "Projects/Current"'));
  assert.ok(calls.includes('UID STORE 42 -FLAGS (\\Seen)'));
});

test("IMAP move returns the destination UID from COPYUID", async () => {
  const calls = [];
  const client = {
    command: async (command) => {
      calls.push(command);
      if (command.startsWith("UID COPY")) {
        return [{ text: "A2 OK [COPYUID 987 55 900] copied" }];
      }
      return [];
    },
  };

  const uid = await moveImapMessageOn(client, "55", "Archive", "message@example.test");
  assert.equal(uid, "900");
  assert.ok(calls.includes('UID COPY 55 "Archive"'));
  assert.ok(calls.includes("UID STORE 55 +FLAGS (\\Deleted)"));
  assert.ok(calls.includes("EXPUNGE"));
  assert.ok(!calls.some((command) => command.startsWith("UID SEARCH")));
});

test("IMAP literal commands send the exact UTF-8 byte count after continuation", async () => {
  const writes = [];
  const lines = ["+ continue", "A1 OK appended"];
  const client = createClient(
    { write: (value) => writes.push(value) },
    { readLine: async () => lines.shift() }
  );
  const literal = "Subject: café\r\n\r\nbody";

  await client.command('APPEND "Drafts" (\\Draft)', literal);

  assert.equal(
    writes[0],
    `A1 APPEND "Drafts" (\\Draft) {${new TextEncoder().encode(literal).byteLength}}\r\n`
  );
  assert.equal(Buffer.from(writes[1]).toString("utf8"), literal);
  assert.equal(writes[2], "\r\n");
});

test("saving an IMAP draft appends the replacement before deleting the previous copy", async () => {
  const calls = [];
  const client = {
    command: async (command, literal) => {
      calls.push({ command, literal });
      if (command === 'LIST "" "*"') {
        return [{ text: '* LIST (\\HasNoChildren \\Drafts) "/" "INBOX/Drafts"', literals: [] }];
      }
      if (command.startsWith("UID SEARCH HEADER")) {
        return [{ text: "* SEARCH 11" }];
      }
      return [];
    },
  };

  const saved = await saveImapDraftOn(
    client,
    "Message-ID: <new@example.test>\r\n\r\nbody",
    "new@example.test",
    "old@example.test",
    "INBOX/Drafts"
  );

  assert.deepEqual(saved, {
    provider_id: "new@example.test",
    provider_folder: "INBOX/Drafts",
  });
  assert.equal(calls[1].command, 'APPEND "INBOX/Drafts" (\\Draft)');
  assert.match(calls[1].literal, /Message-ID: <new@example\.test>/);
  assert.ok(calls.some(({ command }) => command === 'SELECT "INBOX/Drafts"'));
  assert.ok(calls.some(({ command }) => command === "UID STORE 11 +FLAGS (\\Deleted)"));
  assert.ok(calls.some(({ command }) => command === "EXPUNGE"));
});
