const LEASE_MS = 15 * 60 * 1000;

export async function withSyncLease(entity, setupId, run, now = Date.now()) {
  if (!setupId) return run();

  const claimId = crypto.randomUUID();
  const nowIso = new Date(now).toISOString();
  const expiresAt = new Date(now + LEASE_MS).toISOString();
  const claim = await entity.updateMany(
    {
      id: setupId,
      $or: [
        { sync_claim_until: { $lt: nowIso } },
        { sync_claim_until: { $exists: false } },
      ],
    },
    { $set: { sync_claim_id: claimId, sync_claim_until: expiresAt } }
  );
  if (claim.updated !== 1) return { skipped: "already_running" };

  try {
    return await run();
  } finally {
    await entity.updateMany(
      { id: setupId, sync_claim_id: claimId },
      { $unset: { sync_claim_id: "", sync_claim_until: "" } }
    );
  }
}
