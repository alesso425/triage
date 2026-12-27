const KEY_NAME = "visitor-identity";

// Kept for the life of the worker; a cold start re-reads the same stored key.
let cachedSecret = null;

function randomSecret() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// The signing key lives in one server-only record, created the first time the
// app needs it, so no secret has to be configured by hand.
export async function loadVisitorSecret(base44) {
  if (cachedSecret) return cachedSecret;

  try {
    const keys = base44.asServiceRole.entities.VisitorKey;
    const page = await keys.filter({ name: KEY_NAME }, { limit: 1 });
    let record = page?.items?.[0] || null;

    if (!record) {
      try {
        record = await keys.create({ name: KEY_NAME, secret: randomSecret() });
      } catch {
        // Two workers may race to create it; the loser reads the winner's key.
        const retry = await keys.filter({ name: KEY_NAME }, { limit: 1 });
        record = retry?.items?.[0] || null;
      }
    }

    cachedSecret = record?.secret || null;
  } catch {
    // The key store is unreachable right now: fall back to the unsigned identity
    // rather than failing the request outright.
    cachedSecret = null;
  }
  return cachedSecret;
}