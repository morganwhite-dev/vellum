# Design Document: Seal

## Overview

Seal is Vellum's passphrase encryption core. It encrypts a Secret under a Passphrase into an OpenSSL-compatible binary envelope and decrypts it back, detecting wrong passphrases and corruption so garbage is never returned. It runs fully offline in the browser via WebCrypto, with no network calls and no secret material in logs or errors.

Goals:

- Encrypt any Secret under a Passphrase, output bytes the standard `openssl` command can decrypt.
- Decrypt back to the original, never returning data for a wrong passphrase or corrupted envelope.
- Property-based tests for the round-trip and wrong-passphrase properties, per `.kiro/steering/tech.md`.

Non-goals (handled by other specs):

- Page encoding, splitting, and restore flow (Specs "Split", "Page", "Restore").
- Passphrase strength policy (UI concern).
- Any format `openssl enc` cannot read.

## Architecture

The module is split into four focused internal files, each with one responsibility, behind a single public API in `index.ts`. The key-derivation, encryption, and integrity-check logic are separated so each can be tested and reasoned about independently. All crypto is delegated to `crypto.subtle` (WebCrypto) — no third-party crypto library.

Data flow for seal: Secret → Integrity_Wrapper (prepend magic+length+checksum) → PBKDF2(passphrase, salt, 48 bytes) → AES-256-CBC encrypt → `Salted__` || salt || ciphertext.

Data flow for unseal: envelope → check header → PBKDF2 → AES-256-CBC decrypt → verify wrapper (magic, length, checksum) → Secret, or throw.

## Components and Interfaces

### Module layout

- `src/seal/format.ts` — Integrity_Wrapper encode/decode; constants (salt size 8, iterations 600,000, magic bytes).
- `src/seal/crypto.ts` — PBKDF2-SHA256 key derivation (48 bytes: 32-byte key + 16-byte IV in one pass) and AES-256-CBC encrypt/decrypt via `crypto.subtle`.
- `src/seal/envelope.ts` — pack/unpack the `Salted__` (8 bytes) + salt (8 bytes used for derivation; OpenSSL salts are 8 bytes) + ciphertext envelope; salt generation via `crypto.getRandomValues`.
- `src/seal/errors.ts` — error classes and plain-language message strings.
- `src/seal/index.ts` — public API and error mapping.

Each module has a matching test file under `tests/`, per the steering rules.

### Public API

```typescript
export async function seal(secret: Uint8Array, passphrase: string): Promise<Uint8Array>;
export async function unseal(envelope: Uint8Array, passphrase: string): Promise<Uint8Array>;
```

`seal` never logs its inputs. `unseal` throws `WrongPassphraseError` or `CorruptPageError`; both carry the same single `userMessage` string for the UI, because a wrong passphrase and a damaged page cannot be told apart.

### Envelope format (OpenSSL compatible)

```
"Salted__" (8 bytes, ASCII) || salt (8 bytes) || AES-256-CBC ciphertext
```

- Key derivation: PBKDF2-SHA256, 600,000 iterations (OpenSSL's default is 10,000, so decrypting with the `openssl` command needs `-iter 600000`), 8-byte salt, 48 bytes of output: bytes 0–31 are the AES-256 key, bytes 32–47 are the CBC IV. This single-derivation layout matches `openssl enc` exactly and must be verified against the real binary early.

## Data Models

### Integrity_Wrapper (binary prefix inside the plaintext)

```
magic:    4 bytes, ASCII "VLM1"
length:   4 bytes, big-endian byte length of the Secret
checksum: 32 bytes, SHA-256 of the Secret
secret:   N bytes (1 to 100,000)
```

A binary prefix keeps the wrapper compact and deterministic. Decryption proceeds only if all of the following hold:

1. AES-CBC decrypts without a padding error.
2. The magic parses as "VLM1".
3. The declared length matches the remaining byte count.
4. SHA-256 of the recovered Secret equals the stored checksum.

A wrong passphrase yields effectively random plaintext, so the magic check fails; if it accidentally passes, the length and checksum checks catch it. Any single flipped byte in the envelope either breaks padding, magic, length, or the checksum.

### Error taxonomy

| Condition | Error class | userMessage |
|---|---|---|
| Wrapper magic mismatch after CBC decrypt | `WrongPassphraseError` | "That passphrase doesn't unlock this page, or the page is damaged. Check for typos or try another page." |
| CBC padding failure | `WrongPassphraseError` | Same message |
| Length or checksum mismatch | `CorruptPageError` | Same message |
| Envelope shorter than 16 bytes or bad `Salted__` magic | `CorruptPageError` | Same message |

## Correctness Properties

Property 1: Round-trip — for all byte arrays s (1–100,000 bytes, any byte values) and passphrases p, `unseal(seal(s, p), p)` equals s. Property-based test with fast-check.

**Validates: Requirements 2.1, 2.3**

Property 2: Salt freshness — for the same s and p, `seal(s, p)` called twice yields distinct envelopes. Property-based test.

**Validates: Requirements 1.2**

Property 3: Wrong passphrase never returns data — for all s, p1, p2 with p1 ≠ p2, `unseal(seal(s, p1), p2)` throws and never returns Secret material. Property-based test.

**Validates: Requirements 3.1**

Property 4: Corruption always errors — flipping any single byte of the envelope makes `unseal` throw. Property-based test (sampled byte positions).

**Validates: Requirements 3.2**

Property 5: OpenSSL interop — module output decrypts with `openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000` and yields the Integrity_Wrapper followed by the Secret. Integration test with the system binary. Vellum does not accept envelopes made by plain `openssl enc -e`, because they lack the Integrity_Wrapper.

**Validates: Requirements 4.1, 4.2**

Property 6: No leakage — no network calls during seal/unseal (stubbed fetch/XHR); error strings contain no Secret, Passphrase, or key material. Smoke and unit tests.

**Validates: Requirements 5.1, 5.3**

## Error Handling

All failures surface as one of the two error classes above, each with a plain-language `userMessage` (Requirement 6). Neither class exposes raw crypto errors, byte offsets, or input values; `crypto.subtle` failures are caught and re-mapped. Non-ASCII and multi-byte passphrases are normalized to UTF-8 bytes before derivation, so Unicode passphrases behave consistently across browsers and `openssl`.

## Testing Strategy

- **Property-based (fast-check):** the four properties in Correctness Properties, using fake data from `data/sample-secrets.json` and generated byte arrays. Fast, in-memory, no external calls, so PBT is the right fit.
- **Integration (example, 2–3 cases each):** real `openssl` binary round-trips in both directions; no-network smoke test with stubbed fetch.
- **Unit:** error message wording, wrapper encode/decode edge cases (empty-length rejection, max length), UTF-8 passphrase normalization.
- All Secret material in tests comes from `data/sample-secrets.json` or clearly fake generated bytes (Requirement 7).

## Open Issues

- The 48-byte PBKDF2 key+IV derivation is the one subtle compatibility detail; it is verified first, before any other work, against the system `openssl` binary.
