export async function restoreMailboxMessage({
  record,
  restoreAtProvider,
  restoreInApp,
  removeTrashRecord,
}) {
  const providerId = await restoreAtProvider(record);
  await restoreInApp(record, providerId);
  await removeTrashRecord(record.id);
  return { restored: true };
}
