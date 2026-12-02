# Implementation Plan: Restore

## Overview

Twenty-nine tasks to implement the Restore module: shared scaffolding (only if absent), the eleven `src/restore/` files (constants, state machine, error taxonomy, chunk store, the three input adapters, progress, session orchestration, reveal controller, public index), a compile checkpoint, unit tests for the state machine, chunk store, error wording and text-fallback line rejection, the eight property-based tests from the design, integration tests for both decoder paths and the full seal→split→render→restore→unseal pipeline through the real page module, no-network/no-storage smoke tests, and a final full-suite verification run. Each task cites the requirement it covers; every test uses only fake secrets from `data/sample-secrets.json` run through the real Seal and Split modules, with Sheets rendered through the real page module's `renderPage` (page module built per its own spec; if unavailable at test-writing time, the helper builds real-format VLP1 chunks directly per the page spec's chunk layout, clearly labelled).

## Tasks

- [ ] 1. Scaffold shared test setup and module files
  - Create `package.json` with `typescript`, `vitest`, and `fast-check` as dev dependencies, plus `tsconfig.json` and `vitest.config.ts`, only if they do not already exist (the seal and split specs may have created this shared setup).
  - Create empty module files `src/restore/constants.ts`, `src/restore/state-machine.ts`, `src/restore/errors.ts`, `src/restore/chunk-store.ts`, `src/restore/inputs/scanner.ts`, `src/restore/inputs/upload.ts`, `src/restore/inputs/text-fallback.ts`, `src/restore/progress.ts`, `src/restore/session.ts`, `src/restore/reveal.ts`, `src/restore/index.ts` with exported stubs and types (`RestoreState`, `ProgressObject`, `RestoreSession`, `RevealController`, adapters for Page/Split/Seal) per the design.
  - Create `tests/restore/` (with `tests/restore/inputs/`) and a shared helper that: loads fake secrets from `data/sample-secrets.json`, seals them through the seal module's public `seal`, splits the envelope through the split module's public `split`, and builds Page_Inputs by rendering REAL sheets via the page module's `renderPage` from the split Shares (the page module is implemented per its own spec; if it is unavailable at test-writing time, the helper builds real-format VLP1 chunks directly per the page spec's chunk layout, clearly labelled). The helper exposes `rebuildPage(chunks): { data, kind }` matching the real page module's signature.
  - Note: seal, split, and the page module are implemented per their own specs; do not implement them here.

- [ ] 2. Implement constants (`src/restore/constants.ts`)
  - REVEAL_AUTO_HIDE_MS = 15000 and CLIPBOARD_CLEAR_MS = 30000 only, per the design's Decisions 1, 2 and 12; every page-side constant (payload size, parity ratio, group cap, chunks per sheet) belongs to `src/page/constants.ts` and is read from chunk headers, never redefined here.
  - _Requirements: 7.2, 4.2_

- [ ] 3. Implement the state machine (`src/restore/state-machine.ts`)
  - Frozen transition map of frozen sets implementing exactly: Idle → Collecting, Collecting → Rebuilding, Rebuilding → Collecting, Rebuilding → NeedsPassphrase (both kind paths), NeedsPassphrase → Unlocked, NeedsPassphrase → Error, any state → Error, Error → Collecting.
  - `transition(from, event)` returns the next state or throws `IllegalTransitionError` (internal, never user-facing). `Unlocked` has exactly one incoming transition, issued only from the verified-passphrase code path. Pure, no I/O.
  - _Requirements: 8.1, 8.2_

- [ ] 4. Implement the error taxonomy (`src/restore/errors.ts`)
  - Use ONLY the real classes and their exact strings: Seal's `WrongPassphraseError`; Split's `MixedSetsError`, `NotEnoughPagesError`, `DamagedPageError`; the page module's `TooDamagedError`, `NotASealedPageError`, `BackupTooLargeError` — re-exported/aliased by message identity. Define Restore's own three: `LineMismatchError`, `UnreadablePageError`, `CameraUnavailableError` with the exact user-facing strings from the design table (character for character, including the "[k]"/"[count]" substitution).
  - Excess chunk damage (an Erasure_Group over its Repair_Limit) surfaces the page module's `TooDamagedError`; `DamagedPageError` applies only at combine (too few valid pages after damaged shares are skipped).
  - `IllegalTransitionError` internal-only. No message, log, or thrown string contains Secret, Passphrase, Share or envelope bytes, or the jargon words ("QR" unexplained, "PBKDF2", "Lagrange", "Set_Id").
  - _Requirements: 6.2, 10.2, 5.1, 4.4_

- [ ] 5. Implement the chunk store (`src/restore/chunk-store.ts`)
  - Keyed by `(shareIndex, groupIndex, chunkIndex)`; dedup by SHA-256 content hash of the raw VLP1 bytes (in-memory): identical content is a no-op; differing content keeps the copy passing its Chunk_Checksum and counts the other as damaged.
  - Foreign Page_Set_Id (≠ the first accepted Set_Id) never stored; increments a rejection counter and emits the `MixedSetsError` notice without discarding accepted Chunks.
  - Per-group counters: chunksReceived, chunksMissing (expected minus accepted, expected = header dataCount + parityCount), repairLimit (the group's parity count from the chunk headers, ~30% of the group, always at least 2), and repairPossible while missing ≤ limit. Checksum-failed or unparseable Chunks are known-missing, counted against the group's Repair_Limit, never errors by themselves, per the page spec.
  - Counters only ever increment (monotone by construction).
  - _Requirements: 2.1, 2.2, 2.4, 5.1, 5.2, 5.3, 3.4_

- [ ] 6. Implement the scanner adapter (`src/restore/inputs/scanner.ts`)
  - `getUserMedia` for the live stream; per-frame detection via the platform `BarcodeDetector` (feature detection with a `getSupportedFormats` probe), falling back to the vendored MIT-licensed jsQR; zero network requests in both paths.
  - Camera unavailable or permission denied throws `CameraUnavailableError` with its exact message.
  - Each decoded QR symbol is normalized to a raw VLP1 Chunk per the real page spec's 284-byte full-chunk layout (24-byte header + 256-byte payload + 4-byte truncated SHA-256 checksum, QR version 13 at level M); the store parses and verifies — parse failures and checksum failures are known-missing, not errors.
  - _Requirements: 1.1, 10.3, 11.1_

- [ ] 7. Implement the upload adapter (`src/restore/inputs/upload.ts`)
  - File picker for photos and PDFs; photos pass through the same QR decode path as the scanner; PDFs parsed with a vendored pdf.js (committed to the repo, Apache-2.0), each page rendered to a canvas at 2× scale, then the same QR decode path.
  - Decoded symbols are normalized to raw VLP1 Chunks per the real page spec's 284-byte layout (v13/M); parse failures are known-missing. Blank renders, corrupt PDFs, or no decodable symbols throw `UnreadablePageError` with its exact message. All parsing in the browser, zero network.
  - _Requirements: 1.2, 11.1_

- [ ] 8. Implement the text-fallback adapter (`src/restore/inputs/text-fallback.ts`)
  - Accept typed lines from the page module's dedicated typing sheets, exactly per page design D6: 32-character base64 lines, each followed by its two base32 Check_Letters computed as `v = (Σ b_i · ((i mod 5) + 1)) mod 1024` over the line's base64 characters, emitted as `ALPH[v >> 5] ALPH[v & 31]` (RFC 4648 base32 alphabet, no 0 or 1). Typing works from the dedicated typing sheets only, offered only for unsplit backups of 4,096 bytes or less, with that rule stated in one plain-language line in the UI.
  - Reject any failing line with the exact message: "That line doesn't match its check letter. Check for typos and retype the line." — returning per-line results so the UI can mark the offending line.
  - Lines validated one at a time as typed; a batch commits to the Chunk_Store only when every line passes (Decision 11).
  - _Requirements: 1.3, 10.3_

- [ ] 9. Implement the progress snapshot builder (`src/restore/progress.ts`)
  - Frozen plain-data `ProgressObject` built after every accepted, damaged, or rejected Chunk and on every state change: total chunksReceived; per (page, group): chunksReceived, chunksMissing, repairLimit (the group's parity count from headers), repairPossible (missing ≤ limit); pagesFound vs Share_Count_n; per-page sheet counts; pagesRebuilt; damagedChunkCount; state name.
  - Display strings carry both physical and share numbering: "Page 2, group 1: 14 of 20 chunks, repair possible", "pages found: 2 of 3", "page 1: sheets 1–22 of 22" — "sheet x of y" is the physical printed page, "page x of y" is the share's position in the set.
  - Contains no Secret, Passphrase, Share payload, or envelope bytes (Requirement 9.2); monotone fields by construction.
  - _Requirements: 3.1, 3.2, 3.3, 9.1, 9.2, 9.3_

- [ ] 10. Implement the session orchestrator (`src/restore/session.ts`)
  - Owns the state machine; `start()`, `collectChunk(chunk)` (any source, any order), `collectText(text)`, `submitPassphrase(passphrase)`, `getProgress()`, `goBackToCollecting()` (Error → Collecting, keeps valid Chunks).
  - Auto-rebuild: when a Page's every Erasure_Group is complete or missing no more than that group's parity count (the Repair_Limit, from chunk headers), call `pageModule.rebuildPage(chunks)` with no user action; a skipped Chunk is fatal only past the group's Repair_Limit (TooDamagedError).
  - Kind branch: after `rebuildPage` returns `{ data, kind }` — kind "share" collects rebuilt Shares until Threshold_k are met, then calls `splitModule.combine(shares)` (NotEnoughPagesError/DamagedPageError/MixedSetsError propagate verbatim); kind "envelope" skips combine entirely, and the rebuilt Ciphertext_Envelope goes straight to the passphrase step. A one-page backup exists only as the unsplit envelope (kind "envelope"), which skips combine; every Share has Threshold_k ≥ 2, so a single-Share combine never occurs. NeedsPassphrase entered once when the branch produces the envelope (Decision 9); later Pages still accepted.
  - `submitPassphrase` resolves `true` only after `sealModule.unseal` returns a verified Secret (sole trigger of NeedsPassphrase → Unlocked); failure shows the exact WrongPassphraseError message, stays in NeedsPassphrase, unlimited re-entry.
  - _Requirements: 4.1, 4.2, 4.4, 5.1, 6.1, 6.2, 6.3, 8.1, 8.2, 8.3_

- [ ] 11. Implement the reveal controller (`src/restore/reveal.ts`)
  - Secret concealed by default in Unlocked; reveal only while held/tapped; auto-hide after 15 s; copy button clears the clipboard 30 s after copying (timer cancelled and re-run if wiped earlier); "wipe now" control.
  - Wipe routine (Decision 9): zero-fill every Uint8Array holding Secret, Passphrase, Share or envelope bytes, null references, cancel timers, clear a pending clipboard, and run the same routine on `visibilitychange`/`beforeunload`. No localStorage, sessionStorage, IndexedDB, URL, or log writes anywhere in the module.
  - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5_

- [ ] 12. Implement the public API surface (`src/restore/index.ts`)
  - Export `RestoreSession`, `RestoreState`, `ProgressObject`, `RevealController`, callback types, and the error classes; wire the module layout together with no orphaned code.
  - _Requirements: 8.1, 9.1_

- [ ] 13. Checkpoint - Ensure all scaffolding and implementation compile
  - Ensure `tsc` passes and the module compiles cleanly, ask the user if questions arise.

- [ ] 14. Write unit tests: state-machine transitions
  - File: `tests/restore/state-machine.test.ts`
  - Exhaustive legal-transition coverage of the frozen table, including both kind paths into NeedsPassphrase; a sample of illegal transitions (including every attempt to enter Unlocked from anywhere but NeedsPassphrase, and any transition out of Unlocked) throws `IllegalTransitionError` and leaves the state unchanged.
  - _Requirements: 8.1, 8.2_

- [ ] 15. Write unit tests: chunk-store dedup, conflicts, foreign sets
  - File: `tests/restore/chunk-store.test.ts`
  - Duplicate (same key, same content) is a no-op; conflicting duplicate keeps the checksum-passing copy and counts the other damaged; checksum-failed/unparseable Chunks are known-missing against the group's Repair_Limit; foreign Set_Id never stored and rejection doesn't drop accepted Chunks; counters never decrease.
  - _Requirements: 2.1, 2.2, 2.4, 5.1, 5.2, 5.3_

- [ ] 16. Write unit tests: error wording and progress formatting
  - File: `tests/restore/errors.test.ts`
  - Each failure type maps to exactly its taxonomy sentence, character for character, including the "[k]"/"[count]" substitution; excess per-group chunk damage maps to `TooDamagedError` and `DamagedPageError` appears only at combine; no message contains jargon words or byte-level data.
  - Progress strings: "Page 2, group 1: 14 of 20 chunks, repair possible", "pages found: 2 of 3", and "page 1: sheets 1–22 of 22" formats; no Secret material in any snapshot field.
  - _Requirements: 10.2, 3.1, 3.2, 3.3, 9.2_

- [ ] 17. Write unit tests: text-fallback lines and reveal timers
  - File: `tests/restore/inputs/text-fallback.test.ts` and `tests/restore/reveal.test.ts`
  - D6 per-line check-letter rejection (32-char base64 line, two base32 Check_Letters, `v = (Σ b_i · ((i mod 5) + 1)) mod 1024`, `ALPH[v >> 5] ALPH[v & 31]`) with the exact message and correct offending-line index; batch commits only when every line passes.
  - Reveal-controller timers with fake timers: 15 s auto-hide, 30 s clipboard clear, wipe-now cancels and clears, no persistence calls anywhere.
  - _Requirements: 1.3, 7.1, 7.2, 7.3_

- [ ] 18. Write PBT: confluence of collection (Property 1)
  - File: `tests/restore/restore.pbt.ts`
  - **Feature: restore, Property 1: Confluence of collection**
  - fast-check, 100+ iterations: generators produce random valid Chunk multisets (with duplicates, conflicting duplicates, mixed sources) from real rendered sheets, shuffled and re-shuffled; assert identical store snapshots (accepted keys, per-group received/damaged counts, pages found), conflicting duplicates always resolved to the checksum-passing copy, per-group dedup identical across orderings.
  - **Validates: Requirements 1.4, 2.1, 2.2, 2.3, 12.1**

- [ ] 19. Write PBT: end-to-end damage tolerance (Property 2)
  - File: `tests/restore/restore.pbt.ts`
  - **Feature: restore, Property 2: End-to-end damage tolerance**
  - For any fake secret, any valid (k, n), any damage pattern with at most each group's parity count (the per-group Repair_Limit from chunk headers) of missing Chunks in every group of every Page, and at most n − k Pages dropped: real seal → real split → real `renderPage` → collect surviving Chunks in random order → `rebuildPage` → kind branch (combine when share) → unseal returns the exact original secret bytes.
  - **Validates: Requirements 4.1, 4.2, 4.3, 12.2**

- [ ] 20. Write PBT: excess damage fails clearly (Property 3)
  - File: `tests/restore/restore.pbt.ts`
  - **Feature: restore, Property 3: Excess damage fails clearly**
  - Beyond-limit damage — more Chunks missing than some group's parity count in any group (→ `TooDamagedError` with its exact userMessage), or more than n − k Pages dropped (→ `NotEnoughPagesError`/`DamagedPageError` with exact userMessage) — and never returns any Share, envelope, or Secret bytes, in particular never a wrong Secret.
  - **Validates: Requirements 4.4, 12.3**

- [ ] 21. Write PBT: wrong passphrase never returns data (Property 4)
  - File: `tests/restore/restore.pbt.ts`
  - **Feature: restore, Property 4: Wrong passphrase never returns data**
  - For any fake secret and any passphrases p1 ≠ p2: restoring with p2 stays in NeedsPassphrase, displays exactly Seal's WrongPassphraseError string, and produces no Secret material in any output, callback, or Progress_Object field.
  - **Validates: Requirements 6.2, 12.4**

- [ ] 22. Write PBT: mixed backups rejected (Property 5)
  - File: `tests/restore/restore.pbt.ts`
  - **Feature: restore, Property 5: Mixed backups rejected**
  - For two Share_Sets with different Set_Ids (two splits of different fake secrets, rendered through the real page module), collecting Chunks from both triggers the exact MixedSetsError message, stores none of the foreign Chunks, and preserves every previously accepted Chunk.
  - **Validates: Requirements 5.1, 5.2, 5.3, 12.4**

- [ ] 23. Write PBT: text fallback catches single-character errors (Property 6)
  - File: `tests/restore/restore.pbt.ts`
  - **Feature: restore, Property 6: Text fallback catches single-character errors**
  - For any valid typed line from a real dedicated typing sheet (32 base64 characters plus the two D6 base32 Check_Letters, `v = (Σ b_i · ((i mod 5) + 1)) mod 1024`, `ALPH[v >> 5] ALPH[v & 31]`, inputs ≤ 4,096 bytes unsplit), changing exactly one character causes rejection with the exact LineMismatchError message.
  - **Validates: Requirements 1.3, 12.5**

- [ ] 24. Write PBT: progress is monotone (Property 7)
  - File: `tests/restore/restore.pbt.ts`
  - **Feature: restore, Property 7: Progress is monotone**
  - For any random sequence of Chunk events (accepted, duplicated, damaged, foreign, conflicting), every Progress_Object field changes in the direction of progress or not at all; total and per-group chunksReceived, pagesFound, pagesRebuilt never decrease; snapshots contain no Secret material.
  - **Validates: Requirements 2.4, 9.1, 9.3, 12.6**

- [ ] 25. Write PBT: Unlocked unreachable without verified passphrase (Property 8)
  - File: `tests/restore/restore.pbt.ts`
  - **Feature: restore, Property 8: Unlocked unreachable without verified passphrase**
  - For any random sequence of API events (start, collectChunk, collectText, submitPassphrase with wrong values, goBackToCollecting, foreign chunks, arbitrary timers), the session never enters Unlocked unless some submitPassphrase returned true after a verified unseal; any attempted illegal transition throws IllegalTransitionError and leaves the state unchanged.
  - **Validates: Requirements 8.1, 8.2**

- [ ] 26. Write integration tests: both decoder paths on synthetic frames
  - File: `tests/restore/inputs/decoders.test.ts`
  - Run the scanner decode path over synthetic camera frames twice: once with a `BarcodeDetector` stub, once forcing the vendored jsQR fallback; assert both extract the same VLP1 Chunks (real 284-byte layout, QR v13/M) from a rendered fake page and make zero network requests.
  - Run a synthetic photo and a small synthetic PDF (via the vendored pdf.js render) through the upload adapter into the same Chunk collection; assert Chunks from all sources combine identically.
  - _Requirements: 1.1, 1.2, 1.4, 11.1_

- [ ] 27. Write integration tests: full pipeline through real seal, split, and page modules
  - File: `tests/restore/pipeline.test.ts`
  - Full seal → split → real `renderPage` → collect (with per-group damage within each group's parity count, random order) → `rebuildPage` → kind branch → unseal at the boundary configurations: single-page unsplit envelope (kind "envelope" skips combine), k = n = 2, k = 3 of n = 5; assert the exact original fake secret.
  - Wrong passphrase at the boundary stays in NeedsPassphrase with the exact message; mixed sets reject with the exact message; skip gracefully (labelled fallback to real-format VLP1 chunks built directly per the page spec) if seal, split, or the page module is unavailable.
  - _Requirements: 4.3, 6.2, 5.1, 11.2, 12.2_

- [ ] 28. Write smoke tests: no network, no storage, no real keys
  - File: `tests/restore/no-network.test.ts`
  - Stub `fetch` and `XMLHttpRequest` to throw; run an entire restore session (camera-stubbed collect, upload, text fallback, passphrase, reveal, wipe); assert zero network calls.
  - Post-run scan: localStorage, sessionStorage, IndexedDB, URL and console contain no Secret, Passphrase, Share, or envelope material; page-unload discards in-memory material (Requirements 7.4, 7.5, 11.1).
  - Test the commit-time hook blocks a commit containing a known real-key pattern and allows fake data (Requirement 11.3).
  - _Requirements: 7.4, 7.5, 11.1, 11.3_

- [ ] 29. Final verification - Run full vitest suite
  - Run `vitest --run tests/restore/` (and the full suite) and confirm all tests pass, all eight PBT properties hold at 100+ iterations, and no real secrets appear in any output.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2", "3", "4"] },
    { "id": 2, "tasks": ["5", "9"] },
    { "id": 3, "tasks": ["6", "7", "8"] },
    { "id": 4, "tasks": ["10"] },
    { "id": 5, "tasks": ["11"] },
    { "id": 6, "tasks": ["12"] },
    { "id": 7, "tasks": ["13"] },
    { "id": 8, "tasks": ["14", "15", "16", "17"] },
    { "id": 9, "tasks": ["18", "23"] },
    { "id": 10, "tasks": ["19"] },
    { "id": 11, "tasks": ["20", "21"] },
    { "id": 12, "tasks": ["22", "24"] },
    { "id": 13, "tasks": ["25"] },
    { "id": 14, "tasks": ["26", "27"] },
    { "id": 15, "tasks": ["28"] },
    { "id": 16, "tasks": ["29"] }
  ]
}
```

## Notes

- The design's Decisions govern: reveal auto-hide 15 s, clipboard clear 30 s, PDF via vendored pdf.js, QR via BarcodeDetector or vendored jsQR, dedup keyed by (shareIndex, groupIndex, chunkIndex) with SHA-256 content hash, kind branch after rebuild (share → combine, envelope → straight to unseal), NeedsPassphrase entered once at threshold, text batches committed only when every line passes.
- The page module is built per its own spec; the test helper renders real sheets through its `renderPage` and rebuilds through its `rebuildPage` (falling back to clearly labelled real-format VLP1 chunks built directly per the page spec's chunk layout if the module is unavailable at test-writing time).
- All test data comes from `data/sample-secrets.json` through the real seal, split, and page modules; never real secrets.
- PBT tasks (18–25) use fast-check with 100 iterations minimum; each writes into `tests/restore/restore.pbt.ts` and is tagged with its design property number and validating requirement clauses.
- Seal and split are built per their own specs; this plan only provides the shared scaffolding (if absent) and the restore module itself.
