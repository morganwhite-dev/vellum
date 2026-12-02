# Implementation Plan: Split

## Overview

Twenty tasks to implement the Split module: shared test scaffolding first, then the five `src/split/` modules (gf256, shamir, format, errors, index), the public `split`/`combine` API with the design's validation-pipeline ordering, unit tests for format and error wording, the seven property-based tests from the design, boundary and integration tests, and a final full-suite verification run. Each task references the requirement it covers; every test uses only fake data from `data/sample-secrets.json` run through the seal module, or clearly labelled synthetic fake envelopes.

## Tasks

- [ ] 1. Scaffold shared test setup and module files
  - Create `package.json` with `typescript`, `vitest`, and `fast-check` as dev dependencies, plus `tsconfig.json` and `vitest.config.ts`, only if they do not already exist (the seal spec may have created this shared setup).
  - Create empty module files `src/split/gf256.ts`, `src/split/shamir.ts`, `src/split/format.ts`, `src/split/errors.ts`, `src/split/index.ts` with exported stubs and types (`Share`, public `split`/`combine` signatures per the design).
  - Create `tests/split/` directory with a helper that builds Ciphertext_Envelopes by running `data/sample-secrets.json` values through the seal module's public `seal`, falling back to synthetic 16-byte-minimum fake envelopes (clearly labelled fake) when seal is unavailable.
  - Note: seal is implemented per its own spec; do not implement it here.

- [ ] 2. Implement GF(256) arithmetic (`src/split/gf256.ts`)
  - Build the `exp`/`log` lookup tables (generator 3, reduction polynomial 0x11B) at module load.
  - Implement `mul`, `div`, `inv`, and Horner-scheme polynomial evaluation over GF(256).
  - No dependency on any other module; no randomness used here.
  - _Requirements: 1.1_

- [ ] 3. Implement Shamir split and reconstruct (`src/split/shamir.ts`)
  - Share_Payload generation: fresh random coefficients per envelope byte (zero allowed) from `crypto.getRandomValues`, constant term = secret byte, evaluation at x = 1..n via Horner.
  - Reconstruction: Lagrange interpolation over GF(256) to recover the value at x = 0, O(k²) per byte.
  - Pure logic over `Uint8Array`; no `Math.random` anywhere.
  - _Requirements: 1.1, 1.2, 1.3, 5.1, 5.2_

- [ ] 4. Implement VLS1 share format (`src/split/format.ts`)
  - Encode: magic `VLS1`, Set_Id (8 random bytes, once per split), k, n, Share_Index (1..255, never 0), 4-byte big-endian payload length, Share_Payload, 32-byte SHA-256 checksum over all preceding bytes.
  - Decode with full field validation: magic, k range (2..255, ≤ n), n range, index 1..n, payload length agreement with actual byte count, checksum verification.
  - Set_Id generation from `crypto.getRandomValues`.
  - _Requirements: 4.1, 4.2, 4.3_

- [ ] 5. Implement error classes (`src/split/errors.ts`)
  - Define `InvalidThresholdError`, `InvalidShareCountError`, `NotASealedPageError`, `NotEnoughPagesError`, `MixedSetsError`, `DuplicateShareError`, `DamagedPageError`, each carrying the exact `userMessage` string from the design taxonomy.
  - No message, log entry, or thrown exception may include Share payload bytes, envelope bytes, or any derived value; no jargon words ("GF", "polynomial", "Galois", "Lagrange", "coefficient", "Shamir", "byte", hex or binary data).
  - _Requirements: 2.1, 2.2, 3.2, 5.3, 5.4, 5.5, 5.6, 5.9, 6.1, 6.2, 6.3_

- [ ] 6. Implement public API and validation pipeline (`src/split/index.ts`)
  - `split(envelope, thresholdK, shareCountN)`: validate k (2..255) and n (k..255) with exact error messages; validate envelope size (16..100,064 bytes, `NotASealedPageError`); treat the envelope as opaque bytes (no inspection or modification); generate Set_Id and Shares.
  - `combine(shares)`: apply checks in the design's order — (1) verify each Share's checksum, skip and report damaged pages by user-provided position; (2) confirm all remaining Shares share the same Set_Id; (3) confirm no duplicate Share_Index values; (4) confirm header consistency (k, n, payload length agreement, index ≤ n, k ≤ n); (5) confirm enough valid pages remain for k; then Lagrange-interpolate and return the envelope.
  - When fewer than k valid Shares remain after skipping damaged ones, throw `DamagedPageError`; when no damage was detected and simply too few pages given, throw `NotEnoughPagesError` with the "[k]"/"[count]" substitution.
  - Neither function logs or returns Share payload or envelope bytes in errors; zero network requests.
  - _Requirements: 1.1, 2.1, 2.2, 3.1, 3.2, 3.3, 5.1–5.9, 6.1, 6.3, 7.1, 7.2, 7.3_

- [ ] 7. Checkpoint - Ensure all scaffolding and implementation compile
  - Ensure `tsc` passes and the module compiles cleanly, ask the user if questions arise.

- [ ] 8. Write unit tests: GF(256) tables and arithmetic (gf256)
  - File: `tests/split/gf256.test.ts`
  - Cross-check `exp`/`log` table values against published AES GF(256) references; hand-computed `mul`, `div`, `inv`, and Horner evaluation examples; identity checks (mul by 1, mul by 0, inv inv).
  - _Requirements: 1.1_

- [ ] 9. Write unit tests: share format encode/decode (format.ts)
  - File: `tests/split/format.test.ts`
  - Test VLS1 round-trip: encode then decode returns the original metadata and payload for fake envelopes.
  - Test decode rejects bad magic, wrong payload length, index 0 or index > n, k > n, and checksum mismatch; verify the 51+N byte layout offsets.
  - Test Set_Id is 8 bytes, identical across a Share_Set, and differs between two split calls.
  - _Requirements: 4.1, 4.2, 4.3_

- [ ] 10. Write unit tests: error messages and check order (errors.ts, index.ts)
  - File: `tests/split/errors.test.ts`
  - Assert each error class carries the exact plain-language string from the taxonomy, including the "[k]"/"[count]" substitution in `NotEnoughPagesError`.
  - Assert no message contains the jargon words or any byte-level representation (Requirement 6.2, 6.3).
  - Test the combine check order with hand-built fake Shares: checksum-skip happens before Set_Id mismatch; duplicate index reported after Set_Id agreement; header disagreement (k, n, payload length) yields `MixedSetsError`; damaged-then-too-few yields `DamagedPageError`, not `NotEnoughPagesError`.
  - Test the skip-and-report path: one damaged Share among k+1 valid ones returns the correct envelope and reports the damaged position.
  - Test parameter limit boundary cases: k = 1 throws `InvalidThresholdError`, k = 256 throws `InvalidThresholdError`, n < k throws `InvalidShareCountError`, n = 256 throws `InvalidShareCountError`, and k = 2 with n = 255 is accepted without error.
  - _Requirements: 5.3–5.9, 6.1, 6.2, 6.3_

- [ ] 11. Write PBT: round-trip any k-subset (Property 1)
  - File: `tests/split/split.pbt.ts`
  - **Feature: split, Property 1: Round-trip, any k-subset**
  - fast-check, 100+ iterations: for arbitrary fake envelopes, k (2..8), n (k..10), and every subset of size exactly k, `combine(subset)` equals the original envelope.
  - **Validates: Requirements 5.1, 1.1**

- [ ] 12. Write PBT: larger subsets, any order (Property 2)
  - File: `tests/split/split.pbt.ts`
  - **Feature: split, Property 2: Larger subsets, any order**
  - For arbitrary subsets of size k+1..n presented in random permutations, `combine` equals the original envelope.
  - **Validates: Requirements 5.2**

- [ ] 13. Write PBT: fewer than k never returns data (Property 3)
  - File: `tests/split/split.pbt.ts`
  - **Feature: split, Property 3: Fewer than k never returns data**
  - For all subsets of size 1..k−1, `combine` throws `NotEnoughPagesError` and the thrown message contains no envelope or Share bytes.
  - **Validates: Requirements 5.3, 6.3**

- [ ] 14. Write PBT: single-byte corruption always detected (Property 4)
  - File: `tests/split/split.pbt.ts`
  - **Feature: split, Property 4: Single-byte corruption always detected**
  - For any Share and any single byte position (including checksum bytes), flipping that byte causes checksum verification to fail (the Share is skipped or rejected, never silently combined).
  - **Validates: Requirements 4.4**

- [ ] 15. Write PBT: fresh randomness, same rebuild (Property 5)
  - File: `tests/split/split.pbt.ts`
  - **Feature: split, Property 5: Fresh randomness, same rebuild**
  - Two `split` calls on the same fake envelope produce different Share_Payloads and different Set_Ids; any k-subset of either set still rebuilds the original envelope.
  - **Validates: Requirements 1.4, 1.2**

- [ ] 16. Write PBT: mixed sets rejected (Property 6)
  - File: `tests/split/split.pbt.ts`
  - **Feature: split, Property 6: Mixed sets rejected**
  - For subsets containing at least one Share from each of two different Share_Sets, `combine` throws `MixedSetsError` and never returns envelope bytes.
  - **Validates: Requirements 5.4**

- [ ] 17. Write PBT: skip-and-report (Property 7)
  - File: `tests/split/split.pbt.ts`
  - **Feature: split, Property 7: Skip-and-report**
  - For subsets where at least k Shares are undamaged and the rest have one flipped byte, `combine` returns the exact original envelope and reports skipped positions; with fewer than k undamaged, it throws `DamagedPageError`.
  - **Validates: Requirements 5.6, 5.7**

- [ ] 18. Write integration test: round-trip through the real seal module
  - File: `tests/split/seal-integration.test.ts`
  - Seal fake values from `data/sample-secrets.json` with the seal module's public `seal`, split the envelope, combine k Shares, and `unseal` the rebuilt envelope to recover the original fake value.
  - Cover both boundary envelope sizes: a 16-byte minimum synthetic fake envelope (labelled fake) and a maximum-size envelope (100,064 bytes, produced from a 100,000-byte fake Secret) split with k = 3 and n = 255 to confirm the size limit (Requirement 3.1, 3.2).
  - Test envelope-size validation: 15-byte and 100,065-byte fake inputs throw `NotASealedPageError` with the exact message.
  - Skip gracefully if seal is unavailable, using the labelled synthetic fake fallback.
  - _Requirements: 3.1, 3.2, 3.3, 5.1, 7.4_

- [ ] 19. Write smoke test: no network calls and randomness source
  - File: `tests/split/no-network.test.ts`
  - Stub `globalThis.fetch` and `XMLHttpRequest` to throw; run `split` and `combine` on fake data; assert neither triggers the stubs.
  - Assert the module uses `crypto.getRandomValues` only: spy on it and confirm it is called (Set_Id, coefficients) and that `Math.random` is never invoked during split.
  - _Requirements: 7.1, 7.2, 7.3_

- [ ] 20. Final verification - Run full vitest suite
  - Run `vitest --run tests/split/` (and the full suite) and confirm all tests pass, all PBT properties hold at 100+ iterations, and no real secrets appear in any output.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2", "5"] },
    { "id": 2, "tasks": ["3", "4"] },
    { "id": 3, "tasks": ["6"] },
    { "id": 4, "tasks": ["7"] },
    { "id": 5, "tasks": ["8", "9", "10"] },
    { "id": 6, "tasks": ["11"] },
    { "id": 7, "tasks": ["12"] },
    { "id": 8, "tasks": ["13"] },
    { "id": 9, "tasks": ["14"] },
    { "id": 10, "tasks": ["15"] },
    { "id": 11, "tasks": ["16"] },
    { "id": 12, "tasks": ["17"] },
    { "id": 13, "tasks": ["18", "19"] },
    { "id": 14, "tasks": ["20"] }
  ]
}
```

## Notes

- The design's combine check order governs (checksums/skip first, then Set_Id, then duplicates, then header consistency, then threshold count).
- All test envelope inputs come from sealing `data/sample-secrets.json` values through the seal module, or from clearly labelled synthetic fake envelopes when seal is unavailable. Never use real secrets.
- PBT tasks (11–17) use fast-check with 100 iterations minimum; each writes into `tests/split/split.pbt.ts` and is tagged with its design property number.
- Seal is built per its own spec; the scaffolding task only provides the shared vitest/fast-check setup and the envelope-producing test helper, not seal itself.
