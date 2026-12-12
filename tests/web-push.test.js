import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import test from "node:test";
import { encryptPushPayload, isAllowedPushEndpoint } from "../src/lib/web-push.server.js";
import { VAPID_PUBLIC_KEY } from "../src/lib/push-config.js";

if (!globalThis.crypto) {
  Object.defineProperty(globalThis, "crypto", { value: webcrypto });
}

function base64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function derive(keyMaterial, salt, info, length) {
  const key = await crypto.subtle.importKey("raw", keyMaterial, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8)
  );
}

test("VAPID public key is a valid uncompressed P-256 point", () => {
  const normalized = VAPID_PUBLIC_KEY.replace(/-/g, "+").replace(/_/g, "/");
  const bytes = Uint8Array.from(atob(normalized), (character) => character.charCodeAt(0));
  assert.equal(bytes.length, 65);
  assert.equal(bytes[0], 4);
});

test("push encryption produces a decryptable aes128gcm record", async () => {
  const userKeys = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"]
  );
  const userPublicKey = new Uint8Array(await crypto.subtle.exportKey("raw", userKeys.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const payload = { title: "Daytime Triage", body: "Your inbox is ready." };
  const encrypted = await encryptPushPayload(
    { p256dh: base64Url(userPublicKey), auth: base64Url(auth) },
    payload
  );

  const salt = encrypted.slice(0, 16);
  const recordSize = new DataView(encrypted.buffer, encrypted.byteOffset + 16, 4).getUint32(0);
  const publicKeyLength = encrypted[20];
  assert.equal(recordSize, 4096);
  assert.equal(publicKeyLength, 65);
  const serverPublicKeyBytes = encrypted.slice(21, 21 + publicKeyLength);
  const serverPublicKey = await crypto.subtle.importKey(
    "raw",
    serverPublicKeyBytes,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    []
  );
  const sharedSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "ECDH", public: serverPublicKey },
      userKeys.privateKey,
      256
    )
  );
  const userInfo = new TextEncoder().encode("WebPush: info\0");
  const keyInfo = new Uint8Array(userInfo.length + userPublicKey.length + serverPublicKeyBytes.length);
  keyInfo.set(userInfo);
  keyInfo.set(userPublicKey, userInfo.length);
  keyInfo.set(serverPublicKeyBytes, userInfo.length + userPublicKey.length);
  const inputKeyMaterial = await derive(
    sharedSecret,
    auth,
    keyInfo,
    32
  );
  const contentKey = await derive(
    inputKeyMaterial,
    salt,
    new TextEncoder().encode("Content-Encoding: aes128gcm\0"),
    16
  );
  const nonce = await derive(
    inputKeyMaterial,
    salt,
    new TextEncoder().encode("Content-Encoding: nonce\0"),
    12
  );
  const aesKey = await crypto.subtle.importKey("raw", contentKey, "AES-GCM", false, ["decrypt"]);
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: nonce, tagLength: 128 },
    aesKey,
    encrypted.slice(21 + publicKeyLength)
  );
  const decoded = new TextDecoder().decode(plaintext);
  assert.equal(decoded.at(-1), String.fromCharCode(2));
  assert.deepEqual(JSON.parse(decoded.slice(0, -1)), payload);
});

test("push sender only permits known HTTPS push service hosts", () => {
  assert.equal(isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/subscription"), true);
  assert.equal(isAllowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/id"), true);
  assert.equal(isAllowedPushEndpoint("http://fcm.googleapis.com/fcm/send/subscription"), false);
  assert.equal(isAllowedPushEndpoint("https://attacker.example/push"), false);
  assert.equal(isAllowedPushEndpoint("not a url"), false);
});
