# Implementation Plan: Page

## Overview

Twenty-six tasks to implement the Page module: shared test scaffolding first (only if absent), the ten `src/page/` modules (constants, chunker, erasure, chunk-format, qr, layout, panel, text-fallback, errors, index) plus the vendored QR generation library, the public `renderPage`/`rebuildPage` API with the design's pipeline ordering, unit tests for format, check letters, panel wording, and kind sniffing, the seven property-based tests from the design, integration and layout/no-network smoke tests at the size boundaries (256-byte chunk payloads, 284-byte full chunks, 22-QR-sheet maximum at the 100,115-byte Share), and a final full-suite verification run. Each task references the requirement it covers; every test uses only fake data from `data/sample-secrets.json` run through the seal and split modules, or clearly labelled synthetic fake inputs.

## Tasks

- [ ] 1. Scaffold shared test setup and module stubs
  - Create `package.json` with `typescript`, `vitest`, and `fast-check` as dev dependencies, plus `tsconfig.json` and `vitest.config.ts`, only if they do not already exist (the seal and split specs may have created this shared setup).
  - Create empty module files `src/page/constants.ts`, `src/page/chunker.ts`, `src/page/erasure.ts`, `src/page/chunk-format.ts`, `src/page/qr.ts`, `src/page/layout.ts`, `src/page/panel.ts`, `src/page/text-fallback.ts`, `src/page/errors.ts`, `src/page/index.ts` with exported stubs and the public types (`PageInputKind`, `RenderOptions`, `Sheet`, `PageSet`, `renderPage`/`rebuildPage` signatures per the design).
  - Create `tests/page/` with a helper that builds Page_Inputs by sealing `data/sample-secrets.json` values through seal's `seal` and splitting through split's `split`, falling back to clearly labelled synthetic fake byte arrays (16-byte minimum, magic-correct) when those modules are unavailable.
  - _Requirements: 1.2, 6.5, 10.5_

- [ ] 2. Vendor the qrcode-generator library
  - Copy Kazuhiko Arase's `qrcode-generator` (MIT) into `vendor/qrcode-generator/` with its license file; no CDN, no runtime download, no decoder.
  - Verify the license claim at vendoring time and record it; add a build-time self-test stub asserting the vendored copy is byte-identical and pinned by hash.
  - _Requirements: 11.1, 11.2_

- [ ] 3. Implement constants (`src/page/constants.ts`)
  - Named constants: `CHUNK_PAYLOAD_SIZE = 256` (full chunk 284 bytes: 24-byte header + 256 + 4-byte checksum), `QR_ERROR_CORRECTION = 'M'`, `QR_VERSION = 13` (69 × 69 modules, 331-byte capacity at level M), `CHUNKS_PER_SHEET = 24` (6 × 4 grid), `PARITY_RATIO = 0.30`, `MIN_PARITY = 2`, `GROUP_CHUNK_CAP = 255`, `MAX_INPUT = 100_115` (max Share), `MAX_ENVELOPE = 100_064`, `MIN_INPUT = 16` (envelope floor), `MIN_SHARE = 67` (16 + 51 bytes of VLS1 overhead), `TEXT_FALLBACK_MAX = 4096`, `TEXT_LINE_CHARS = 32`, magics `VLP1`, `VLS1`, `Salted__`.
  - _Requirements: 2.1, 3.2, 3.3, 5.1, 5.2, 8.1, 4.1_

- [ ] 4. Implement the chunker (`src/page/chunker.ts`)
  - Slice the input into Data_Chunks of exactly 256 bytes (final chunk shorter); data count = ceil(L / 256).
  - Group planning: parity per group = max(MIN_PARITY, ceil(r · data)); groups split so each group's data + parity ≤ 255 — when data + parity exceeds 255 the input splits into multiple groups with consecutive group indices; at the large end this is the normal case (the 100,115-byte max Share's 392 data + 118 parity chunks form two groups of 196 data + 59 parity each; 65,536 bytes form 2 groups of 128 + 39). Chunk-count arithmetic as pure functions of input length and Parity_Ratio.
  - _Requirements: 2.1, 2.4, 3.2, 3.3_

- [ ] 5. Implement systematic Reed-Solomon erasure coding (`src/page/erasure.ts`)
  - Import `mul`, `inv` from `src/split/gf256.ts` (0x11B polynomial); no reimplementation.
  - Parity generation: build a (k+m) × k Vandermonde matrix at the DETERMINISTIC evaluation points x = 1, 2, …, k+m (the first k+m of 1..255) — no randomness anywhere in the parity. The matrix, and therefore the parity, depends only on k and m, both carried in every Chunk header. Row-reduce the top k rows to identity, apply the same operations to the bottom m rows to get the systematic generator [I | P]; parity chunk j byte t = Σ_i P[j][i] · d_i[t].
  - Determinism: two renders of the same Share produce byte-identical Chunks; the only random value in any render is the fresh Page_Set_Id of an envelope input.
  - Rebuild: collect any k surviving rows (identity row e_i for data chunk i, P row j for parity chunk j), invert the k × k GF(256) matrix by Gaussian elimination with pivot search, multiply to recover the group's data bytes.
  - _Requirements: 3.1, 3.3, 3.4, 2.3_

- [ ] 6. Implement kind sniffing and opaque input handling (`src/page/chunker.ts` or `index.ts` support)
  - Sniff the kind from the leading magic only: `VLS1` = Share, `Salted__` = envelope; neither, an input below the envelope floor of 16 bytes, or a Share below the 67-byte floor (16 + 51 bytes of VLS1 overhead) throws `NotASealedPageError`.
  - Read only the Share header fields Set_Id, Threshold_k, Share_Count_n, Share_Index for the panel; never decode payloads.
  - Page_Set_Id: the Share's Set_Id, or 8 fresh bytes per render from `crypto.getRandomValues` for an envelope.
  - _Requirements: 1.3, 1.4, 5.1, 5.5_

- [ ] 7. Implement the VLP1 chunk format (`src/page/chunk-format.ts`)
  - Encode: magic `VLP1` (4), Page_Set_Id (8), Threshold_k (1), Share_Count_n (1), Share_Index (1, 0 for envelope), group index (1), chunk index (2 BE), data count (2 BE), parity count (2 BE), payload length (2 BE), payload, Chunk_Checksum (4, first 4 bytes of WebCrypto SHA-256 over all preceding bytes). Full chunk = 284 bytes (24 + 256 + 4); payload length 1..256.
  - Parse with full per-field validation per the design: magic, header-length floor, Page_Set_Id agreement, k/n/index agreement, group/index/count agreement, exact final-chunk length derivation, checksum; unparseable or checksum-failed chunks are known-missing, never an error by themselves.
  - _Requirements: 4.1, 4.2, 4.4, 4.5, 6.4_

- [ ] 8. Implement QR encoding (`src/page/qr.ts`)
  - Thin wrapper over the vendored generation-only library; select the smallest QR version at level M that holds the chunk — version 13 (69 × 69 modules, 331-byte capacity) for every full 284-byte Data_Chunk and every Parity_Chunk; smaller versions only for a group's shorter final Data_Chunk; no mixed versions within a Page_Set except that final chunk.
  - _Requirements: 2.1, 2.2, 11.1, 11.2_

- [ ] 9. Implement sheet layout (`src/page/layout.ts`)
  - US Letter geometry: 12.7 mm margins, 190.5 × 254 mm printable area, 6 × 4 grid of 31.75 mm cells, quiet zones, module size 0.40 mm (version-13 QR at 27.6 mm + 1.6 mm quiet zone per side); assert no Sheet exceeds 24 Chunks and no QR is scaled down.
  - Chunk-to-sheet assignment, "sheet x of y" and "page x of y" numbering, continuation Sheets; every Sheet carries the panel and the same Page_Set_Id. Sheet-count expectations: 22 QR sheets at the 100,115-byte maximum (510 chunks over 2 groups), 14 at 65,536 bytes, 1 at the small end.
  - Typing sheets (Text_Fallback, inputs ≤ 4,096 bytes only) are dedicated Sheets with no QR codes, appended after the QR sheets of the same Page_Set with "sheet x of y" continuing the count; up to ~56 lines per typing sheet in one column at ~4 mm line height.
  - _Requirements: 5.2, 5.3, 5.4, 9.1, 9.3_

- [ ] 10. Implement the how-to-read panel (`src/page/panel.ts`)
  - Plain-English panel on every Sheet: what this page is, how many pages needed (k of n, or "1 page, no splitting"), which page this is (Share_Index), how to restore (scan with the Vellum app, or type the lettered lines when present), the honest limits sentence.
  - For envelope inputs only, the exact openssl line: `openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in page.bin -pass pass:<your passphrase>` plus the honest typing instructions: for an unsplit backup of 4,096 bytes or less, type the lines on the typing sheets, drop the two check letters at the end of each line, run `base64 -d` (or an equivalent decoder) on the typed characters to produce page.bin, then run the openssl command with the passphrase; hand-typing works only for unsplit backups of 4,096 bytes or less — larger backups need the Vellum app. Include the passphrase-required note (the passphrase is needed for both the app path and the openssl path; without it the data cannot be read).
  - Jargon rules: "QR", "chunk", "parity" never appear unexplained ("square codes", "blocks", "spare blocks"); Vellum version and format names VLP1/VLS1 on every Sheet.
  - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 9.3_

- [ ] 11. Implement the text fallback (`src/page/text-fallback.ts`)
  - For inputs ≤ 4,096 bytes: standard base64 (RFC 4648) in 32-character lines, each followed by a two-character Check_Letter — `v = (Σ_i b_i · ((i mod 5) + 1)) mod 1024` over the line's base64 characters, emitted as `ALPH[v >> 5] ALPH[v & 31]` with the base32 alphabet (no 0/1); above 4,096 bytes print the one-line note instead.
  - Lines print on DEDICATED typing sheets appended after the QR sheets of the same Page_Set, "sheet x of y" continuing the count: a 4,096-byte input has 171 lines across 4 typing sheets; a 16-byte input has 1 line, 1 typing sheet. The QR sheets themselves carry no text-fallback lines.
  - Panel labelling with typing instructions and the Sheet's footer identification; check-letter verification for rebuild-side use.
  - _Requirements: 8.1, 8.2, 8.3_

- [ ] 12. Implement error classes (`src/page/errors.ts`)
  - Define `TooDamagedError`, `MixedSetsError`, `BackupTooLargeError`, `NotASealedPageError`, each carrying the exact `userMessage` string from the design taxonomy; one message per failure type.
  - Distinct over-limit rejections: an envelope input over 100,064 bytes throws `NotASealedPageError` (Seal cannot produce a larger envelope, so it is not a sealed page at all); a Share over 100,115 bytes throws `BackupTooLargeError` (real but unprintable).
  - No message, log, URL, or thrown value contains input bytes, payload bytes, derived data, or any hex/binary representation.
  - _Requirements: 3.6, 4.3, 5.5, 6.3, 10.4_

- [ ] 13. Implement the public API and pipeline (`src/page/index.ts`)
  - `renderPage(input, options?)`: size validation (envelope 16..100,064 bytes, Share 67..100,115 bytes; over-limit envelope → `NotASealedPageError`, over-limit Share → `BackupTooLargeError`), kind sniff, Page_Set_Id derivation, chunking, group planning, parity, VLP1 wrapping, sheet assignment, SVG emission (self-contained, no external fonts/scripts/styles); Parity_Ratio configurable with the MIN_PARITY clamp.
  - `rebuildPage(chunks)`: accept chunks in any order, de-duplicate, verify every checksum before reconstruction, confirm one Page_Set_Id (else `MixedSetsError`), per group confirm enough survivors (else `TooDamagedError`), solve, concatenate in chunk-index order, return `{ data, kind }`.
  - All randomness from `crypto.getRandomValues`, all hashing WebCrypto; zero network requests; no logging of data.
  - _Requirements: 1.1, 1.2, 2.3, 3.1, 5.5, 6.1, 6.2, 6.3, 6.4, 6.5, 9.2, 10.1, 10.2, 10.3_

- [ ] 14. Checkpoint - Ensure all modules compile
  - Ensure `tsc` passes and all ten `src/page/` modules compile cleanly, ask the user if questions arise.

- [ ] 15. Write unit tests: chunk format, check letters, panel wording, kind sniffing
  - File: `tests/page/chunk-format.test.ts`, `tests/page/text-fallback.test.ts`, `tests/page/panel.test.ts`, `tests/page/kind.test.ts` (or one file per area)
  - VLP1 encode/parse round-trip on fixed vectors; every per-field validation rule; 284-byte layout offsets.
  - Check_Letter computation against hand-computed values; single-character flips mismatch; base64 line round-trip.
  - Typing-sheet assertions: text-fallback lines appear only on dedicated typing sheets appended after the QR sheets with "sheet x of y" continuing; check letters drop cleanly for `base64 -d`.
  - Panel copy: exact openssl string for envelope inputs with the full typing instructions (type lines, drop the two check letters, `base64 -d` to page.bin, then openssl with `-iter 600000`; unsplit ≤ 4,096 only, larger need the app); jargon rules (no unexplained "QR"/"chunk"/"parity"); VLP1/VLS1/version present; footer carries Page_Set_Id (short form and hex), "page x of y", "sheet x of y".
  - Kind sniffing: VLS1 → share, `Salted__` → envelope, neither → `NotASealedPageError`; size rejections with the exact messages: 15 bytes, an envelope over 100,064 bytes (`NotASealedPageError`), a Share over 100,115 bytes (`BackupTooLargeError`).
  - Error classes carry the exact taxonomy strings.
  - _Requirements: 4.1–4.5, 8.1–8.3, 7.1–7.5, 9.3, 1.3, 5.1, 5.5, 10.4_

- [ ] 16. Write PBT: round-trip, any size, any order (Property 1)
  - File: `tests/page/page.pbt.ts`
  - **Feature: page, Property 1: Round-trip, any size, any order**
  - fast-check, 100+ iterations: for arbitrary fake Page_Inputs of both kinds (16 bytes to the maximum Share), render and rebuild from all Chunks in random orders; the result equals the original bytes and kind, and the chunk count equals the pure-function value from input length and Parity_Ratio. Deterministic parity: two renders of the same Share produce byte-identical Chunks; two renders of the same envelope differ only in their fresh Page_Set_Id, and either Page_Set rebuilds the exact original bytes.
  - **Validates: Requirements 1.1, 1.5, 2.4, 6.1**

- [ ] 17. Write PBT: up-to-erasure-limit tolerance (Property 2)
  - File: `tests/page/page.pbt.ts`
  - **Feature: page, Property 2: Up-to-erasure-limit tolerance**
  - For any valid input, any Parity_Ratio, and any subset of each Erasure_Group missing up to Repair_Limit Chunks, rebuilding from the survivors in any order returns the exact original bytes (covers the end-to-end assertion of 6.2).
  - **Validates: Requirements 3.5, 6.2**

- [ ] 18. Write PBT: excess damage fails clearly, never wrongly (Property 3)
  - File: `tests/page/page.pbt.ts`
  - **Feature: page, Property 3: Excess damage fails clearly, never wrongly**
  - For any pattern missing more than Repair_Limit Chunks of some Erasure_Group, `rebuildPage` throws `TooDamagedError` with the exact message and never returns bytes.
  - **Validates: Requirements 3.6**

- [ ] 19. Write PBT: single-byte corruption detected (Property 4)
  - File: `tests/page/page.pbt.ts`
  - **Feature: page, Property 4: Single-byte corruption detected**
  - For any rendered Chunk and any single byte position (including the Chunk_Checksum bytes), flipping that byte causes checksum verification to fail and the Chunk to be treated as known-missing, asserted per flipped byte. The 2⁻³² chance of a miss per damaged chunk (4 truncated SHA-256 bytes) is a design note, not an assertion.
  - **Validates: Requirements 4.4, 4.5**

- [ ] 20. Write PBT: mixed pages rejected (Property 5)
  - File: `tests/page/page.pbt.ts`
  - **Feature: page, Property 5: Mixed pages rejected**
  - For any two Page_Sets from distinct inputs (or the same input twice, yielding different Page_Set_Ids for envelopes), any mix with at least one Chunk from each throws `MixedSetsError` with the exact message and returns no bytes.
  - **Validates: Requirements 4.3, 6.3**

- [ ] 21. Write PBT: layout never overflows (Property 6)
  - File: `tests/page/page.pbt.ts`
  - **Feature: page, Property 6: Layout never overflows**
  - For any valid input up to the maximum, every Chunk is assigned to exactly one Sheet, no Sheet holds more than 24 Chunks, every QR fits its grid cell at the design's module size, the QR sheet count equals ceil(total chunks / 24) — 22 sheets at the 100,115-byte maximum with its two Erasure_Groups — and typing-sheet lines (dedicated sheets, continuing "sheet x of y") never exceed the ~56-line per-sheet budget.
  - **Validates: Requirements 5.3, 5.4**

- [ ] 22. Write PBT: text fallback round-trip and detection (Property 7)
  - File: `tests/page/page.pbt.ts`
  - **Feature: page, Property 7: Text fallback round-trip and detection**
  - For any Page_Input ≤ 4,096 bytes, the concatenated base64 lines (check letters removed) decode to the exact original bytes, and any single changed character in any line causes its Check_Letter to mismatch.
  - **Validates: Requirements 8.2**

- [ ] 23. Write integration test: split and unsplit end-to-end at the boundaries
  - File: `tests/page/integration.test.ts`
  - Full chain at the size boundaries: seal a fake Secret, split the envelope (k = 3, n = 5) so the Share reaches toward the 100,115-byte Share ceiling and the envelope toward its 100,064-byte ceiling, render one Share, `rebuildPage`, `combine` with the sibling Shares, `unseal` — recovering the original fake value.
  - Full chain at the 16-byte minimum: minimum synthetic fake envelope, render, rebuild, unseal.
  - Unsplit path: seal a small fake value, render the envelope directly (kind = envelope, panel carries the openssl command), rebuild, unseal.
  - Skip gracefully with the labelled synthetic fake fallback when seal or split is unavailable.
  - _Requirements: 1.1, 1.4, 5.1, 6.1, 6.2, 7.2_

- [ ] 24. Write smoke test: layout at max size and QR snapshot
  - File: `tests/page/layout-smoke.test.ts`
  - Single execution: render a 100,115-byte Share and assert 22 sheets, the 24/24/… chunk assignment, TWO Erasure_Groups (196 data + 59 parity each), and geometry within the printable area; render the 16-byte minimum (1 QR sheet + 1 typing sheet, 1 line) and the 4,096-byte text-fallback boundary (1 QR sheet + 4 typing sheets, 171 lines).
  - Compare the vendored library's QR output for a known chunk against a fixed byte-exact SVG snapshot and the pinned vendor hash.
  - Assert the design's 300 dpi scannability rules hold at the geometry level: module size ≥ 3 dots at 300 dpi, quiet zones ≥ 4 modules, and ink-dark-on-paper contrast only (Requirement 9.4).
  - _Requirements: 5.1, 5.4, 9.4, 11.1_

- [ ] 25. Write smoke test: no network calls and randomness source
  - File: `tests/page/no-network.test.ts`
  - Stub `globalThis.fetch` and `XMLHttpRequest` to throw; run `renderPage` and `rebuildPage` on fake data; assert zero requests.
  - Spy on `crypto.getRandomValues` (envelope Page_Set_Id only — the parity evaluation points are deterministic) and assert `Math.random` is never invoked; confirm hashing goes through WebCrypto.
  - _Requirements: 10.1, 10.2, 2.3_

- [ ] 26. Final verification - Run full vitest suite
  - Run `vitest --run tests/page/` (and the full suite) and confirm all tests pass, all seven PBT properties hold at 100+ iterations, and no real secrets appear in any output.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1", "2"] },
    { "id": 1, "tasks": ["3"] },
    { "id": 2, "tasks": ["4", "12"] },
    { "id": 3, "tasks": ["5", "6"] },
    { "id": 4, "tasks": ["7"] },
    { "id": 5, "tasks": ["8", "10", "11"] },
    { "id": 6, "tasks": ["9"] },
    { "id": 7, "tasks": ["13"] },
    { "id": 8, "tasks": ["14"] },
    { "id": 9, "tasks": ["15"] },
    { "id": 10, "tasks": ["16"] },
    { "id": 11, "tasks": ["17", "18"] },
    { "id": 12, "tasks": ["19", "20"] },
    { "id": 13, "tasks": ["21", "22"] },
    { "id": 14, "tasks": ["23", "25"] },
    { "id": 15, "tasks": ["24"] },
    { "id": 16, "tasks": ["26"] }
  ]
}
```

## Notes

- All test Page_Inputs come from sealing or splitting `data/sample-secrets.json` values through the real seal and split modules, or from clearly labelled synthetic fake byte arrays when those are unavailable. Never use real secrets.
- PBT tasks (16–22) use fast-check with 100 iterations minimum, all in `tests/page/page.pbt.ts`, each tagged with its design property number.
- The design's Decisions D1–D12 govern: Page_Input union, typed rebuild result, 24 chunks per Sheet, 256-byte payload at level M (284-byte full chunk, version-13 QR), 30% parity with m ≥ 2, deterministic evaluation points x = 1..k+m (parity depends only on k and m; two Share renders byte-identical), base32 check letters on dedicated typing sheets (inputs ≤ 4,096 bytes only, "sheet x of y" continuing), 4-byte truncated SHA-256 checksum, per-group counts in headers, sheets as the continuation unit, the vendored `qrcode-generator` library, and no PDF. Exact limits: envelope 16..100,064 bytes, Share 67..100,115 bytes; the maximum Share renders 22 QR sheets in two groups of 196 + 59.
- Wave placement keeps file-writing tasks that touch `tests/page/page.pbt.ts` in separate waves (16 alone, then pairs 17/18, 19/20, 21/22) so parallel executors do not conflict.
