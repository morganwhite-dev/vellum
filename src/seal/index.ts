/**
 * Seal: Vellum's passphrase encryption core.
 * OpenSSL-compatible envelope: "Salted__" + 8-byte salt + AES-256-CBC,
 * PBKDF2-SHA256 at 600,000 iterations. The plaintext carries a 40-byte
 * integrity wrapper so a wrong passphrase or damage is always detected.
 */
import { deriveKeyAndIv, SALT_SIZE } from "./crypto.js";
import { packEnvelope, unpackEnvelope } from "./envelope.js";
import { CorruptPageError, WrongPassphraseError } from "./errors.js";
import { unwrapSecret, wrapSecret } from "./format.js";

export { WrongPassphraseError, CorruptPageError, USER_MESSAGE } from "./errors.js";

const MIN_SECRET = 1;
const MAX_SECRET = 100_000;

export async function seal(secret: Uint8Array, passphrase: string): Promise<Uint8Array> {
  if (secret.length < MIN_SECRET || secret.length > MAX_SECRET) {
    throw new RangeError("Secret must be between 1 and 100,000 bytes.");
  }
  if (passphrase.length === 0) {
    throw new RangeError("A passphrase is required.");
  }
  const salt = crypto.getRandomValues(new Uint8Array(SALT_SIZE));
  const { key, iv } = await deriveKeyAndIv(passphrase, salt);
  const wrapped = await wrapSecret(secret);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-CBC", iv: iv as BufferSource }, key, wrapped as BufferSource),
  );
  return packEnvelope(salt, ciphertext);
}

export async function unseal(envelope: Uint8Array, passphrase: string): Promise<Uint8Array> {
  const { salt, ciphertext } = unpackEnvelope(envelope);
  if (ciphertext.length === 0 || ciphertext.length % 16 !== 0) throw new CorruptPageError();
  const { key, iv } = await deriveKeyAndIv(passphrase, salt);
  let plaintext: Uint8Array;
  try {
    plaintext = new Uint8Array(
      await crypto.subtle.decrypt({ name: "AES-CBC", iv: iv as BufferSource }, key, ciphertext as BufferSource),
    );
  } catch {
    throw new WrongPassphraseError();
  }
  return unwrapSecret(plaintext);
}
