# Implementation Plan: Seal

## Overview

Twelve tasks to implement the Seal module from scaffolding through property-based tests, unit tests, integration tests, and final smoke tests. Tasks are ordered so each step builds on the previous: types first, then implementation, then tests from property-based through integration.

## Tasks

- [ ] 1. Scaffold module files and types
  - Create `src/seal/errors.ts` with `WrongPassphraseError` and `CorruptPageError` classes, each with a `userMessage` field holding the plain-language message strings from the design.
  - Create `src/seal/format.ts` with Integrity_Wrapper constants (`MAGIC = "VLM1"`, `HEADER_SIZE = 40`), `wrapSecret(secret: Uint8Array): Uint8Array`, and `unwrapSecret(plaintext: Uint8Array): Uint8Array` (throws on bad magic, length mismatch, checksum mismatch).
  - Create `src/seal/crypto.ts` with `deriveKeyAndIv(passphrase: string, salt: Uint8Array): Promise<{ key: CryptoKey; iv: Uint8Array }>` using PBKDF2-SHA256, 600,000 iterations, 48-byte output (key = bytes 0–31, IV = bytes 32–47).
  - Create `src/seal/envelope.ts` with `packEnvelope(salt: Uint8Array, ciphertext: Uint8Array): Uint8Array` and `unpackEnvelope(envelope: Uint8Array): { salt: Uint8Array; ciphertext: Uint8Array }` (throws `CorruptPageError` on bad magic or insufficient length).
  - Create `src/seal/index.ts` exporting the public `seal` and `unseal` function signatures (stubs, to be implemented in task 2).

- [ ] 2. Implement `seal(secret, passphrase)` and `unseal(envelope, passphrase)`
  - `seal`: generate 8-byte random salt via `crypto.getRandomValues`, call `deriveKeyAndIv`, call `wrapSecret`, encrypt with AES-256-CBC via `crypto.subtle.encrypt`, pack with `packEnvelope`, return the envelope.
  - `unseal`: call `unpackEnvelope`, call `deriveKeyAndIv`, decrypt with `crypto.subtle.decrypt` (re-throw AES padding errors as `WrongPassphraseError`), call `unwrapSecret`, return the Secret.
  - Ensure neither function logs any parameter or intermediate value.

- [ ] 3. Write property-based test: round-trip (Req 2.1, 2.3)
  - File: `tests/seal/seal.pbt.ts`
  - Use fast-check: for arbitrary `Uint8Array` (1–100,000 bytes) and arbitrary string passphrases, assert `unseal(seal(s, p), p)` equals s.
  - Use `data/sample-secrets.json` values as named test cases alongside the generated ones.

- [ ] 4. Write property-based test: wrong passphrase never returns data (Req 3.1)
  - File: `tests/seal/seal.pbt.ts` (additional property in the same file)
  - Use fast-check: for arbitrary s, p1, p2 (p1 ≠ p2), assert `unseal(seal(s, p1), p2)` throws a `WrongPassphraseError` or `CorruptPageError` (both carry the same message).
  - Assert no Secret material appears in `error.userMessage`.

- [ ] 5. Write property-based test: salt freshness (Req 1.2)
  - File: `tests/seal/seal.pbt.ts`
  - For arbitrary s and p, assert `seal(s, p)` called twice produces envelopes that differ in their salt bytes (positions 8–15 of the envelope).

- [ ] 6. Write property-based test: single-byte corruption (Req 3.2)
  - File: `tests/seal/seal.pbt.ts`
  - For a fixed s and p, generate an envelope; for arbitrary byte index within the envelope, flip that byte; assert `unseal` always throws.

- [ ] 7. Write unit tests: Integrity_Wrapper encode/decode (format.ts)
  - File: `tests/seal/format.test.ts`
  - Test: `wrapSecret` then `unwrapSecret` returns the original for each sample in `data/sample-secrets.json`.
  - Test: `unwrapSecret` throws `CorruptPageError` on bad magic, wrong declared length, and wrong checksum.

- [ ] 8. Write unit tests: envelope pack/unpack (envelope.ts)
  - File: `tests/seal/envelope.test.ts`
  - Test: `unpackEnvelope(packEnvelope(salt, ct))` returns the original salt and ciphertext.
  - Test: `unpackEnvelope` throws `CorruptPageError` when input is shorter than 16 bytes or when the first 8 bytes are not `Salted__`.

- [ ] 9. Write unit tests: error messages (errors.ts, Req 6)
  - File: `tests/seal/errors.test.ts`
  - Test: both error classes carry the identical single message, which contains the word "passphrase" and does not contain "padding", "PBKDF2", "block size" or "decryption".
  - Test: neither message leaks placeholder values from test inputs.

- [ ] 10. Write integration test: OpenSSL interop (Req 4.1, 4.2)
  - File: `tests/seal/openssl.integration.test.ts`
  - Test: encrypt the fake email recovery codes from `data/sample-secrets.json` with `seal`, pipe the bytes to `openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000`, strip the 40-byte Integrity_Wrapper header, and assert the rest matches the original text.
  - Skip gracefully if the `openssl` binary is not present on the host.

- [ ] 11. Write smoke test: no network calls (Req 5.1)
  - File: `tests/seal/no-network.test.ts`
  - Stub `globalThis.fetch` and `XMLHttpRequest` to throw before running `seal` and `unseal` with fake data.
  - Assert neither function triggers the stubs.

- [ ] 12. Create the config file and verify tests pass
  - Create `.kiro/specs/seal/.config.kiro` with the spec config JSON.
  - Run `vitest --run tests/seal/` and confirm all tests pass, no real secrets appear in output, and the PBT properties hold.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2"] },
    { "id": 2, "tasks": ["3", "7", "8", "9"] },
    { "id": 3, "tasks": ["4", "5", "6", "10", "11"] },
    { "id": 4, "tasks": ["12"] }
  ]
}
```

Task 12 verifies all prior work, so it is the only task in the final wave.

## Notes

- PBT tasks (3, 4, 5, 6) use fast-check with 100 iterations minimum. Run with `vitest --run --reporter verbose` to see run counts.
- The 48-byte PBKDF2 key+IV derivation is the most likely compatibility pitfall. The task 10 integration test covers this; run it first on a new machine before spending time on other tasks.
- Use only Fake_Data (`data/sample-secrets.json`) in all tests. Never paste or type real credentials.
