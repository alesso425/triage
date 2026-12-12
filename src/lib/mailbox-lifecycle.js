const MAILBOX_RECORDS = [
  "MailMessage",
  "MailFolder",
  "FolderRule",
  "MailTrash",
  "MailBackfill",
  "MailWebhookSubscription",
];

export async function deleteMailboxRecords(entities, source) {
  for (const name of MAILBOX_RECORDS) {
    await entities[name].deleteMany({ source });
  }
}

export async function deleteImapMailbox(entities, source, accountId) {
  await deleteMailboxRecords(entities, source);
  await entities.MailCredential.deleteMany({ account_id: accountId });
  await entities.MailAccount.delete(accountId);
}
