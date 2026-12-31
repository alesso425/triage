// Called by the upload route with the file address it created itself, so the
// recorded upload is always one this visitor's own request produced. Pass the
// visitor-scoped client, which narrows every read and create automatically.
export async function recordAttachment(base44, { file_uri, name }) {
  const files = base44.asServiceRole.entities.MailAttachment;
  const existing = await files.filter({ file_uri }, { limit: 1 });
  const found = existing?.items?.[0];
  if (found) return found;
  return files.create({ file_uri, name });
}

// Returns the attachments this visitor may send; throws for a reference that
// was never uploaded here or belongs to another visitor.
export async function assertOwnedAttachments(base44, attachments) {
  const items = (attachments || []).filter((item) => item?.file_uri);
  if (!items.length) return [];

  const page = await base44.asServiceRole.entities.MailAttachment.filter(
    { file_uri: { $in: items.map((item) => item.file_uri) } },
    { limit: 20 }
  );
  const owned = new Set((page?.items ?? []).map((record) => record.file_uri));
  const foreign = items.find((item) => !owned.has(item.file_uri));
  if (foreign) {
    throw new Error(
      `The attachment “${foreign.name || "file"}” isn’t available. Re-attach the file and try again.`
    );
  }
  return items;
}