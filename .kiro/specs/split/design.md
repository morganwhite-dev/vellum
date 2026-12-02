# Design Document: Split

## Overview

Split is Vellum's secret-sharing module. It takes a Ciphertext_Envelope produced by the Seal module and splits it into n Shares using Shamir's secret-sharing scheme over GF(256), such that any k of them rebuild the original envelope exactly, while fewer than k reveal nothing about its contents. It also performs the inverse Combine operation: validating a set of provided Shares, skipping damaged ones, and applying Lagrange interpolation to recover the envelope. It runs fully offline in the browser, never sees the passphrase or plaintext, and handles the envelope only as opaque bytes.

Goals:

- Split any Seal-compatible envelope (16 to 100,064 bytes) into n self-describing, self-checking Shares, any k of which rebuild the envelope exactly.
- Detect damaged, mismatched, or duplicate Shares before any reconstruction is attempted.
- Property-based tests for the round-trip, corruption-detection, freshness, mixed-set, and skip-and-report properties, per `.kiro/steering/tech.md`.

Non-goals (handled by other specs):

- Encrypting secrets or deriving keys (Seal).
- Rendering Shares onto printable pages or scanning them back (Page, Restore).
- Passphrase handling, integrity verification of the recovered envelope's contents (Seal's job at unseal time).

## Architecture

The module is split into five focused internal files, each with one responsibility, behind a single public API in `index.ts`. The GF(256) arithmetic, share format, and error mapping are separated so each can be tested and reasoned about independently. All randomness comes from `crypto.getRandomValues` — no third-party crypto library, no `Math.random`.

Data flow for split: Ciphertext_Envelope → validate size and parameters → generate Set_Id and per-byte polynomial coefficients → evaluate each polynomial at x = 1..n (Horner scheme over GF256) → wrap each result in the VLS1 share format → append SHA-256 checksum per Share.

Data flow for combine: Shares → verify each checksum, skip and report damaged pages → confirm common Set_Id → reject duplicate Share_Index values → confirm header consistency (k, n, payload length agreement, index ≤ n, k ≤ n) → confirm enough valid pages remain for Threshold_k → Lagrange interpolation over GF256 → Ciphertext_Envelope.

```mermaid
flowchart LR
    A[Ciphertext_Envelope] -->|split| B[Shamir over GF256]
    B -->|n evaluations| C[Share 1..n VLS1]
    C -->|any k, any order| D[Validate + checksum]
    D -->|Lagrange interpolation| A
```

## Components and Interfaces

### Module layout

- `src/split/gf256.ts` — GF(2^8) exp/log lookup tables, `mul`, `div`, `inv`, and the Horner-scheme polynomial evaluation. No dependency on any other module.
- `src/split/shamir.ts` — Share_Payload generation (fresh random coefficients, evaluate at x = 1..n) and reconstruction via Lagrange interpolation. Pure logic over `Uint8Array`.
- `src/split/format.ts` — VLS1 share encode/decode, Set_Id generation, checksum computation and verification.
- `src/split/errors.ts` — error classes and plain-language message strings.
- `src/split/index.ts` — public API, validation pipeline ordering, error mapping.

Each module has a matching test file under `tests/split/`, per the steering rules.

### Public API

```typescript
export function split(
  envelope: Uint8Array,
  thresholdK: number,
  shareCountN: number
): Promise<Share[]>;

export function combine(shares: Uint8Array[]): Promise<Uint8Array>;
```

`split` returns n `Share` objects, each carrying its bytes and parsed metadata (Set_Id, k, n, Share_Index). `combine` accepts raw Share byte sequences in any order and returns the original Ciphertext_Envelope bytes, or throws one of the error classes below. Neither function logs envelope or Share payload bytes (Requirement 7.3).

### GF(256) tables and arithmetic

All Shamir arithmetic happens in GF(2^8) with the AES reduction polynomial 0x11B. The field is realized as two 256-entry lookup tables built once at module load:

- `exp[0..510]`: `exp[i] = 3^i` in the field, with `log[exp[i]] = i` for i < 255. The generator 3 is a primitive element of GF(2^8) under 0x11B, matching the standard AES tables.
- Multiplication: `mul(a, b) = a === 0 || b === 0 ? 0 : exp[log[a] + log[b]]`.
- Inversion: `inv(a) = exp[255 - log[a]]` (a ≠ 0).
- Division: `div(a, b) = mul(a, inv(b))`.

0x11B is chosen over other reduction polynomials (e.g. 0x11D, used in some Reed-Solomon implementations) because it is the field WebCrypto's AES already operates in, it is the most widely documented and audited GF(256) instantiation, and its tables are cross-checkable against published AES references. The choice of polynomial is internal — both split and combine use the same tables, so no interoperability constraint exists — but 0x11B keeps the implementation aligned with the best-known field arithmetic and its published test vectors.

Both the x-coordinates (Share_Index values 1..255) and the secret bytes (envelope byte values 0..255) live in GF(256). Each envelope byte is an independent secret: a fresh polynomial of degree k−1 is drawn per byte, with the constant term equal to the secret byte and all other coefficients uniform random over 0..255 (zero allowed, from `crypto.getRandomValues`, fresh per call). Excluding zero would leak information: it would bias the coefficient distribution and break the information-theoretic guarantee that fewer than k shares reveal nothing.

**Evaluation (split):** for each envelope byte position j and each x in 1..n, the payload byte is computed with the Horner scheme:

```
y = a[k-1]
for i = k-2 down to 0:
    y = mul(y, x) XOR a[i]
```

where `a[0]` is the secret byte. Horner needs k−1 multiplications and k−1 additions per evaluation, versus building powers of x separately.

**Reconstruction (combine):** given k points (x_i, y_i), the secret is the value at x = 0:

```
secret = sum over i of  y_i * prod over m≠i of  (0 - x_m) / (x_i - x_m)
```

where subtraction is XOR and division uses `div`. The numerator and denominator products can be computed once per i with the mul table; each basis coefficient costs at most k−1 multiplications, so reconstruction is O(k²) field operations per envelope byte.

## Data Models

### Share byte layout (VLS1 format)

```
Offset  Size  Field
------  ----  ---------------------------------------------------------------
0       4     magic: ASCII "VLS1"                     fixed constant
4       8     Set_Id                                  random per split call,
                                                      must match across all
                                                      shares in a set
12      1     Threshold_k                             2..255
13      1     Share_Count_n                           k..255
14      1     Share_Index                             1..n, never 0
15      4     payload length, big-endian u32         = byte length of the
                                                      Ciphertext_Envelope,
                                                      16..100064
19      N     Share_Payload                           N Shamir bytes, one
                                                      per envelope byte
19+N    32    Share_Checksum                          SHA-256 over bytes
                                                      [0, 19+N)
------ ----  ---------------------------------------------------------------
Total   51+N
```

On combine, each field is validated as follows:

- **magic** must be exactly `VLS1`; a mismatch marks the Share as damaged (skipped, reported).
- **Set_Id** must match across all surviving Shares; any disagreement triggers the "different backups" error.
- **Threshold_k** must be 2..255, ≤ n, and agree across Shares.
- **Share_Count_n** must be ≥ k, ≤ 255, and agree across Shares.
- **Share_Index** must be 1..n, unique among provided Shares.
- **payload length** must agree across Shares and equal the actual payload byte count.
- **Share_Checksum** must equal SHA-256 of all preceding bytes; a mismatch marks the Share as damaged (skipped, reported).

A binary, self-describing format keeps each page verifiable in isolation, before any reconstruction is attempted. This is what allows the skip-and-report behavior for damaged pages rather than a hard failure on any single bad scan.

### Error taxonomy

Check order on combine (Requirement 5.8): (1) verify each Share's checksum and skip damaged pages; (2) confirm all remaining Shares share the same Set_Id; (3) confirm no duplicate Share_Index values; (4) confirm header consistency (k, n, payload length agreement, index ≤ n, k ≤ n); (5) confirm enough valid pages remain to meet Threshold_k. Steps 2–5 return hard errors; only step 1 skips. When fewer than k valid Shares remain after skipping damaged ones, the error thrown is `DamagedPageError`; `NotEnoughPagesError` is thrown only when no damage was detected and simply not enough pages were given.

| Condition | Error class | userMessage |
|---|---|---|
| k < 2 or k > 255 | `InvalidThresholdError` | "The number of pages needed to unlock (k) must be between 2 and 255." |
| n < k or n > 255 | `InvalidShareCountError` | "The total number of pages (n) must be at least as large as the unlock threshold (k) and no greater than 255." |
| Envelope < 16 bytes or > 100,064 bytes | `NotASealedPageError` | "That backup is not a valid sealed page." |
| Fewer than k valid Shares provided and none were skipped for damage | `NotEnoughPagesError` | "Not enough pages. You need [k] pages to unlock this backup; only [count] were provided." |
| Shares from different Share_Sets (differing Set_Ids) | `MixedSetsError` | "These pages are from different backups and cannot be combined." |
| Two or more Shares share a Share_Index | `DuplicateShareError` | "The same page was provided more than once. Each page must be different." |
| One or more Shares failed checksum but enough valid pages remain | — (not an error; skipped pages reported) | e.g. "Skipped page 2: it looks damaged or unreadable." |
| One or more Shares failed checksum and the remaining valid Shares are fewer than k | `DamagedPageError` | "One of the pages is damaged or unreadable. Check that it was scanned cleanly." |
| Any two Shares disagree on k, n, or payload length | `MixedSetsError` | "These pages are from different backups and cannot be combined." |
| Any Share has index > n, or k > n | `MixedSetsError` | "These pages are from different backups and cannot be combined." |

The "different backups" message is reused for the cross-Share disagreement cases (Requirement 5.9) because from the user's perspective, pages that disagree on their own structure are indistinguishable from pages from different backups. None of these messages contain "GF", "polynomial", "Lagrange", or any byte-level detail (Requirement 6.2).

### Why the checksum is needed

Shamir's scheme has no built-in way to distinguish a corrupted share from a valid one. If one of k provided shares has a single flipped payload byte, Lagrange interpolation still runs to completion — it simply produces a different, wrong envelope at that byte position. Without per-share checksums, that wrong envelope is only caught later, at unseal time (if the passphrase happens to be entered), or worse, never. The SHA-256 checksum over all preceding bytes gives per-Share, per-page detection before reconstruction, which is what enables the skip-and-report semantics of Requirement 5.6: damaged pages are identified by the position the user provided them, reported, and excluded, and only if the remaining valid count falls below k does the operation fail outright.

## Correctness Properties

Property 1: Round-trip, any k-subset — for all valid envelopes, k, n, and subsets of size exactly k drawn from the Share_Set, `combine(subset)` equals the original envelope. Property-based test with fast-check.

**Validates: Requirements 5.1, 1.1**

Property 2: Larger subsets, any order — for all valid subsets of size k+1..n from the same Share_Set, presented in any permutation, `combine(subset)` equals the original envelope. Property-based test.

**Validates: Requirements 5.2**

Property 3: Fewer than k never returns data — for all valid Share_Sets and all subsets of size 1..k−1, `combine(subset)` throws `NotEnoughPagesError` and never returns envelope or Share bytes. Property-based test.

**Validates: Requirements 5.3**

Property 4: Single-byte corruption always detected — for any Share and any single byte position within it, including the checksum bytes themselves, flipping that byte causes checksum verification to fail. Property-based test.

**Validates: Requirements 4.4**

Property 5: Fresh randomness, same rebuild — for any envelope, k, n, two separate `split` calls produce different Share_Payloads and different Set_Ids, yet `combine` on any k-subset of either set returns the original envelope. Property-based test.

**Validates: Requirements 1.4**

Property 6: Mixed sets rejected — for any two Share_Sets produced from different envelopes (or different split calls on the same envelope, which yields different Set_Ids), presenting any subset containing at least one Share from each set causes `combine` to throw `MixedSetsError` and never return envelope bytes. Property-based test.

**Validates: Requirements 5.4**

Property 7: Skip-and-report — for any Share_Set, any k, n, and any subset of Shares where at least k are undamaged and the rest have a single byte flipped (making them fail their checksum), `combine` returns the exact original envelope and reports the positions of the skipped pages; if fewer than k undamaged Shares remain, `combine` throws `DamagedPageError`. Property-based test.

**Validates: Requirements 5.6**

**Redundancy check:** no redundant properties identified. Each validates a distinct failure mode: exact-k reconstruction, over-k reconstruction in any order, under-k rejection, corruption detection, randomness freshness, set-mixing rejection, and skip-and-report (tolerate damaged pages if enough valid ones remain). Properties 1 and 2 could in principle be merged ("any subset of size ≥ k"), but they validate different acceptance criteria (5.1 vs 5.2) and the under-k boundary between them is already covered by Property 3, so they are kept separate for traceability.

## Error Handling

All failures surface as the error classes in the taxonomy above, each with a plain-language `userMessage` (Requirement 6). No error class, log entry, or exception message includes Share payload bytes, envelope bytes, or any derived value (Requirements 6.3, 7.3). Checksum failures are not errors per se: they cause the Share to be skipped, its position reported to the user, and the pipeline to continue with the remaining valid Shares. A hard failure occurs only if the count of surviving valid Shares falls below Threshold_k (Requirement 5.6). The check order of Requirement 5.8 is fixed: checksums first, then Set_Id agreement, then duplicate indexes, then cross-Share consistency (k, n, payload length, index ≤ n, k ≤ n), then threshold count. All randomness comes from `crypto.getRandomValues` (coefficients and Set_Id), never `Math.random` (Requirement 7.2), and the module makes zero network requests (Requirement 7.1).

### Limitation: Combine cannot re-verify the reconstructed envelope

The Ciphertext_Envelope contains an internal integrity structure (the Integrity_Wrapper inside the Seal plaintext), but verifying it requires the passphrase, which Split never sees. Combine therefore verifies the result only structurally: the reconstructed byte count equals the payload length declared by every surviving Share. It cannot cryptographically confirm the rebuild. This limitation is inherited by design: catching a wrong rebuild is Seal's job at unseal time.

The Share_Checksum is an unkeyed SHA-256. It reliably detects accidental damage (bad scans, smudges, truncation) because a random byte change almost certainly alters the digest. It does not stop a deliberate forger: anyone who can modify a Share can also recompute the checksum and produce a Share that passes verification with wrong polynomial values. Tamper detection is Seal's job: the authenticated Integrity_Wrapper (magic, length, SHA-256 checksum checked inside the plaintext at unseal time) is what catches a wrong rebuild. Split's checksums are for detecting accidents before wasting time on interpolation; they provide no cryptographic authentication guarantee.

## Testing Strategy

- **Property-based (fast-check):** the seven properties in Correctness Properties, minimum 100 iterations each, using Ciphertext_Envelopes produced by sealing Fake_Data values from `data/sample-secrets.json` through the Seal module, or clearly fake generated byte arrays labelled as such. All computation is in-memory and pure, so PBT is the right fit. Each test is tagged with a comment referencing the design property: `**Feature: split, Property {number}: {property_text}**`.
- **Unit (example):** error message wording (exact strings from the taxonomy), check-order pipeline (damaged-then-mixed, duplicate-then-threshold, etc.), GF256 table values against published AES references, Horner and Lagrange against hand-computed examples.
- **Integration (example, 2–3 cases each):** split→combine through the real Seal module with fake secrets at the 16-byte and 100,064-byte envelope boundaries; no-network smoke test with stubbed fetch/XHR.
- All envelope material in tests comes from sealing `data/sample-secrets.json` values or explicitly fake generated bytes (Requirement 7.4).

### Performance notes

The worst case is a 100,064-byte envelope split into n = 255 shares at k = 255: each envelope byte requires a fresh degree-254 polynomial and 255 evaluations, i.e. O(envelope_size × n × k) field multiplications — roughly 6.5 billion in the absolute worst case, which is not a realistic configuration. At the practical worst case (100 KB envelope, n = 5, k = 3), the cost is about 100,064 × 5 × 3 ≈ 1.5 million table lookups, well under 50 ms in a browser. Combine is O(k²) per byte, at most 100,064 × k² ≈ 90 million lookups at k = 255, again fine in-browser for realistic k (3–5). The 100 KB envelope is fully split and combined in-memory with no streaming; memory use is n × envelope_size bytes of Share payload, about 25 MB at n = 255, acceptable for the browser target.

## Open Issues

- The payload-length field is 4 bytes big-endian, comfortably covering the 100,064-byte maximum; no varint needed.
- Share_Index is 1 byte, capping n at 255. This matches the Requirements and is noted as a hard format limit for any future versioning (a `VLS2` magic would be required to change it).
- The "skipped page" reporting message ("Skipped page 2: ...") is an inline notice, not one of the enumerated error strings; its exact wording will be finalized against the UI copy in the Page/Restore specs.
