import { VAPID_PUBLIC_KEY } from "./push-config.js";

const textEncoder = new TextEncoder();
const PUSH_TTL_SECONDS = 60 * 60 * 24;
const PUSH_HOST_SUFFIXES = [
  "fcm.googleapis.com",
  "push.services.mozilla.com",
  "push.apple.com",
  "notify.windows.com",
];

function decodeBase64Url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function encodeBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function concatBytes(...parts) {
  const result = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

export function isAllowedPushEndpoint(endpoint) {
  try {
    const url = new URL(endpoint);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      (!url.port || url.port === "443") &&
      PUSH_HOST_SUFFIXES.some(
        (suffix) => url.hostname === suffix || url.hostname.endsWith(`.${suffix}`)
      )
    );
  } catch {
    return false;
  }
}

async function hmacSha256(keyBytes, message) {
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, message));
}

async function hkdfExpand(prk, info, length) {
  const blocks = [];
  let previous = new Uint8Array();
  for (let counter = 1; blocks.reduce((total, block) => total + block.length, 0) < length; counter += 1) {
    previous = await hmacSha256(prk, concatBytes(previous, info, new Uint8Array([counter])));
    blocks.push(previous);
  }
  return concatBytes(...blocks).slice(0, length);
}

async function hkdf(salt, inputKeyMaterial, info, length) {
  const pseudoRandomKey = await hmacSha256(salt, inputKeyMaterial);
  return hkdfExpand(pseudoRandomKey, info, length);
}

function privateJwk(privateKeyBytes, publicKeyBytes) {
  if (privateKeyBytes.length !== 32 || publicKeyBytes.length !== 65 || publicKeyBytes[0] !== 4) {
    throw new Error("VAPID keys must be a matching P-256 base64url key pair.");
  }
  return {
    kty: "EC",
    crv: "P-256",
    d: encodeBase64Url(privateKeyBytes),
    x: encodeBase64Url(publicKeyBytes.slice(1, 33)),
    y: encodeBase64Url(publicKeyBytes.slice(33, 65)),
    ext: true,
    key_ops: ["sign"],
  };
}

async function signingKeys(privateKeyBytes, publicKeyBytes) {
  const jwk = privateJwk(privateKeyBytes, publicKeyBytes);
  const privateKey = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );
  const publicKey = await crypto.subtle.importKey(
    "jwk",
    { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, ext: true },
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"]
  );
  const probe = textEncoder.encode("triage-vapid-key-check");
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    privateKey,
    probe
  );
  if (
    !(await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      publicKey,
      signature,
      probe
    ))
  ) {
    throw new Error("The configured VAPID public and private keys do not match.");
  }
  return { privateKey, jwk };
}

async function createVapidAuthorization(endpoint, subject, keys) {
  const audience = new URL(endpoint).origin;
  const issuedAt = Math.floor(Date.now() / 1000);
  const header = encodeBase64Url(textEncoder.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = encodeBase64Url(
    textEncoder.encode(JSON.stringify({ aud: audience, exp: issuedAt + 12 * 60 * 60, sub: subject }))
  );
  const unsignedToken = `${header}.${claims}`;
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    keys.privateKey,
    textEncoder.encode(unsignedToken)
  );
  return `vapid t=${unsignedToken}.${encodeBase64Url(new Uint8Array(signature))}, k=${VAPID_PUBLIC_KEY}`;
}

export async function encryptPushPayload(subscription, payload) {
  const userPublicKeyBytes = decodeBase64Url(subscription.p256dh);
  const authSecret = decodeBase64Url(subscription.auth);
  if (userPublicKeyBytes.length !== 65 || authSecret.length !== 16) {
    throw new Error("The stored push subscription has invalid encryption keys.");
  }

  const userPublicKey = await crypto.subtle.importKey(
    "raw",
    userPublicKeyBytes,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    []
  );
  const serverKeyPair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"]
  );
  const serverPublicKeyBytes = new Uint8Array(
    await crypto.subtle.exportKey("raw", serverKeyPair.publicKey)
  );
  const sharedSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "ECDH", public: userPublicKey },
      serverKeyPair.privateKey,
      256
    )
  );

  const keyInfo = concatBytes(
    textEncoder.encode("WebPush: info\0"),
    userPublicKeyBytes,
    serverPublicKeyBytes
  );
  const inputKeyMaterial = await hkdf(authSecret, sharedSecret, keyInfo, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const contentKey = await hkdf(salt, inputKeyMaterial, textEncoder.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, inputKeyMaterial, textEncoder.encode("Content-Encoding: nonce\0"), 12);
  const aesKey = await crypto.subtle.importKey("raw", contentKey, "AES-GCM", false, ["encrypt"]);
  const plaintext = concatBytes(textEncoder.encode(JSON.stringify(payload)), new Uint8Array([2]));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, tagLength: 128 }, aesKey, plaintext)
  );

  const recordSize = new Uint8Array(4);
  new DataView(recordSize.buffer).setUint32(0, 4096);
  return concatBytes(
    salt,
    recordSize,
    new Uint8Array([serverPublicKeyBytes.length]),
    serverPublicKeyBytes,
    ciphertext
  );
}

export async function sendWebPush(subscription, payload, { privateKey, subject }) {
  if (!isAllowedPushEndpoint(subscription.endpoint)) {
    throw new Error("The push subscription endpoint is not a supported HTTPS push service.");
  }
  const publicKeyBytes = decodeBase64Url(VAPID_PUBLIC_KEY);
  const keys = await signingKeys(decodeBase64Url(privateKey), publicKeyBytes);
  const [authorization, body] = await Promise.all([
    createVapidAuthorization(subscription.endpoint, subject, keys),
    encryptPushPayload(subscription, payload),
  ]);
  const response = await fetch(subscription.endpoint, {
    method: "POST",
    redirect: "manual",
    headers: {
      Authorization: authorization,
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(PUSH_TTL_SECONDS),
      Urgency: "normal",
    },
    body,
  });
  return { status: response.status, ok: response.ok };
}
