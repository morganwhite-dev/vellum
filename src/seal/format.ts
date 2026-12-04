/**
 * Integrity_Wrapper: the binary prefix inside the plaintext.
 *
 * Layout (40-byte header followed by the secret):
 *   magic:    4 bytes, ASCII "VLM1"
 *   length:   4 bytes, big-endian byte length of the Secret
 *   checksum: 32 bytes, SHA-256 of the Secret
 *
 * Decryption proceeds only if the magic parses, the declared length matches
 * the remaining byte count, and SHA-256 of the recovered Secret equals the
 * stored checksum.
 */

import { CorruptPageError, WrongPassphraseError } from "./errors.js";

export const MAGIC = "VLM1";
export const HEADER_SIZE = 40;

const MAGIC_BYTES = new TextEncoder().encode(MAGIC);

/** SHA-256 digest of the bytes, via WebCrypto (Requirement 5.2). */
async function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return new Uint8Array(digest);
}

/**
 * Prepend the Integrity_Wrapper to the secret.
 * Returns `header (40 bytes) || secret`.
 */
export async function wrapSecret(secret: Uint8Array): Promise<Uint8Array> {
  const checksum = await sha256(secret);
  const out = new Uint8Array(HEADER_SIZE + secret.length);
  out.set(MAGIC_BYTES, 0);
  new DataView(out.buffer).setUint32(4, secret.length, false);
  out.set(checksum, 8);
  out.set(secret, HEADER_SIZE);
  return out;
}

/**
 * Strip and verify the Integrity_Wrapper.
 *
 * Throws CorruptPageError for any wrapper integrity failure: bad magic,
 * wrong declared length, or checksum mismatch. At the format level a
 * malformed wrapper is corrupt data; a wrong passphrase is caught earlier
 * by the CBC padding failure mapping in `unseal`. Both error classes
 * carry the identical plain-language userMessage (Requirement 6).
 */
export async function unwrapSecret(plaintext: Uint8Array): Promise<Uint8Array> {
  if (plaintext.length < HEADER_SIZE) {
    throw new CorruptPageError();
  }
  for (let i = 0; i < MAGIC_BYTES.length; i++) {
    if (plaintext[i] !== MAGIC_BYTES[i]) {
      throw new WrongPassphraseError();
    }
  }
  const declaredLength = new DataView(
    plaintext.buffer,
    plaintext.byteOffset,
    plaintext.byteLength,
  ).getUint32(4, false);
  const secret = plaintext.subarray(HEADER_SIZE);
  if (declaredLength !== secret.length) {
    throw new CorruptPageError();
  }
  const checksum = await sha256(secret);
  for (let i = 0; i < 32; i++) {
    if (checksum[i] !== plaintext[8 + i]) {
      throw new CorruptPageError();
    }
  }
  // Return a copy so callers cannot alias the input buffer.
  return secret.slice();
}
