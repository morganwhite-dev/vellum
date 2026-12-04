/**
 * Key derivation, OpenSSL `enc -pbkdf2` style.
 *
 * PBKDF2-SHA256 with 600,000 iterations and an 8-byte salt, producing
 * 48 bytes in a single derivation: bytes 0–31 are the AES-256 key,
 * bytes 32–47 are the CBC IV. This matches
 * `openssl enc -aes-256-cbc -pbkdf2 -iter 600000` (Requirement 4.2).
 */

export const ITERATIONS = 600_000;
export const SALT_SIZE = 8;
export const DERIVED_LENGTH = 48; // 32-byte key + 16-byte IV

const encoder = new TextEncoder();

export async function deriveKeyAndIv(
  passphrase: string,
  salt: Uint8Array,
): Promise<{ key: CryptoKey; iv: Uint8Array }> {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(passphrase) as BufferSource,
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const derived = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        hash: "SHA-256",
        salt: salt as BufferSource,
        iterations: ITERATIONS,
      },
      keyMaterial,
      DERIVED_LENGTH * 8,
    ),
  );
  const key = await crypto.subtle.importKey(
    "raw",
    (derived.subarray(0, 32) as Uint8Array) as BufferSource,
    "AES-CBC",
    false,
    ["encrypt", "decrypt"],
  );
  const iv = derived.slice(32, 48);
  return { key, iv };
}
