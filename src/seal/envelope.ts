/**
 * Ciphertext_Envelope: OpenSSL wire format.
 *
 *   "Salted__" (8 bytes, ASCII) || salt (8 bytes) || AES-256-CBC ciphertext
 */

import { CorruptPageError } from "./errors.js";

export const ENVELOPE_MAGIC = "Salted__";
const MAGIC_BYTES = new TextEncoder().encode(ENVELOPE_MAGIC);
export const MIN_ENVELOPE_SIZE = 16; // magic (8) + salt (8)

export function packEnvelope(
  salt: Uint8Array,
  ciphertext: Uint8Array,
): Uint8Array {
  const out = new Uint8Array(MAGIC_BYTES.length + salt.length + ciphertext.length);
  out.set(MAGIC_BYTES, 0);
  out.set(salt, MAGIC_BYTES.length);
  out.set(ciphertext, MAGIC_BYTES.length + salt.length);
  return out;
}

export function unpackEnvelope(envelope: Uint8Array): {
  salt: Uint8Array;
  ciphertext: Uint8Array;
} {
  if (envelope.length < MIN_ENVELOPE_SIZE) {
    throw new CorruptPageError();
  }
  for (let i = 0; i < MAGIC_BYTES.length; i++) {
    if (envelope[i] !== MAGIC_BYTES[i]) {
      throw new CorruptPageError();
    }
  }
  const salt = envelope.slice(8, 16);
  const ciphertext = envelope.slice(16);
  return { salt, ciphertext };
}
