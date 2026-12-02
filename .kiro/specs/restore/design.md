# Design Document: Restore

## Overview

Restore is Vellum's recovery half. It turns printed pages back into the Secret: it collects Chunks from a phone camera, uploaded photos or a PDF, or typed text; rebuilds each Page's input through the Page module's `rebuildPage`; branches on the returned kind — a Share goes to Split's `combine`, an unsplit Ciphertext_Envelope goes straight to Seal's `unseal`; asks once for the Passphrase; and unseals the Ciphertext_Envelope through the Seal module. The Secret is shown only after unlock, only on request, and only briefly.

Restore runs fully offline in the browser on phone, tablet and laptop. It never sends secret material anywhere, never writes it to storage, URLs or logs, and never shows a Secret until the user has both provided the correct Passphrase and explicitly asked to see it. When something is missing, damaged or mismatched, Restore says so in plain language and says what is still needed — chunk counts per Erasure_Group, sheet counts, page counts — without ever emitting cryptographic or binary detail.

Restore is an orchestrator: it owns collection state, the state machine, the reveal controller and the progress reporting. All cryptography belongs to Seal, all secret sharing to Split, all page encoding to the Page module (`src/page/`, see `.kiro/specs/page/design.md`, Decisions D1–D12, which are authoritative for every shared constant). Restore consumes the real Page, Split and Seal public APIs and their exact error messages.

Goals:

- Accept Chunks from camera, upload and typed text, in any order, with duplicates and damage, and rebuild Pages automatically within each Erasure_Group's Repair_Limit.
- Tolerate up to each group's parity count of missing Chunks per Erasure_Group and up to Share_Count_n minus Threshold_k lost Pages, end to end.
- Branch on `rebuildPage`'s returned kind: combine Shares via Split's `combine`, or pass the envelope straight to Seal's `unseal`, surfacing their plain-language errors verbatim.
- Show the Secret only after a correct Passphrase and an explicit reveal, auto-hiding it and clearing the clipboard on timers, and wiping it on demand.
- Property-based tests for the confluence, end-to-end damage tolerance, excess-damage failure, wrong-passphrase, mixed-set, text-fallback, progress-monotonicity and state-machine properties, per `.kiro/steering/tech.md`.

Non-goals (handled by other specs):

- Encryption and key derivation (Seal).
- Shamir splitting and Lagrange combining (Split — Restore calls `combine`).
- Page rendering, VLP1 chunk format, erasure coding, check-letter design (Page — Restore consumes `renderPage`/`rebuildPage` outputs).
- Passphrase strength policy, backup creation UI.

## Architecture

Restore is split into seven focused internal files, each with one responsibility, behind a public session API in `index.ts`. The chunk store, state machine, reveal controller and input adapters are separate so each can be tested and reasoned about independently. All randomness and cryptography stay in WebCrypto / the vendored QR decoder; no third-party network-capable library is loaded at runtime.

Pipeline data flow:

```
Scanner (camera)  ─┐
Upload_Input      ─┼─→ normalize to VLP1 Chunks ─→ Chunk_Store (dedup by page+group+index)
Text_Fallback     ─┘                                │
                                                    ▼
                              per Page: rebuildPage (Page module) → { data, kind }
                                                    │
                          kind = "share" ── collect to Threshold_k ─→ combine (Split module)
                              │
                              └─ kind = "envelope" ── envelope straight through (no combine)
                                                    │
                                                    ▼
                                       NeedsPassphrase → unseal (Seal module)
                                                    │
                                   Ciphertext_Envelope → Secret
                                                    ▼
                              Reveal_Controller (tap / 15s / copy 30s / wipe)
```

```mermaid
flowchart LR
    CAM[Scanner getUserMedia + BarcodeDetector or vendored QR] --> N[normalize to VLP1 Chunks]
    UP[Upload photo or PDF via vendored pdf.js to canvas] --> N
    TXT[Text_Fallback typed lines with D6 check letters] --> N
    N --> S[Chunk_Store dedup by page+group+index]
    S --> R[rebuildPage per Page]
    R -->|kind = share| K{k >= Threshold_k?}
    K -->|yes| C[combine Split]
    R -->|kind = envelope| E[envelope passes through]
    K -->|not yet| S
    C --> U[unseal Seal]
    E --> U
    U --> V[Reveal_Controller]
    S --> P[Progress_Object read-only]
```

### Input paths

- **Scanner**: `getUserMedia` for the live stream; per-frame detection via the platform `BarcodeDetector` when `('BarcodeDetector' in window)` is true, otherwise a vendored MIT-licensed QR decoder (e.g. jsQR, vendored into the repo, zero network). Each decoded symbol is a VLP1 Chunk — 284 bytes for a full chunk, QR version 13 at level M — parsed per the Page module's VLP1 format (magic `VLP1`, per the page design's Data Models).
- **Upload_Input**: photos pass through the same QR decode path; PDFs are parsed with a vendored pdf.js (Apache-2.0, vendored), each page rendered to a canvas at a fixed scale, then the same QR decode path runs on the rendered image.
- **Text_Fallback**: the Page module prints dedicated typing sheets for inputs of 4,096 bytes or less — base64 lines of 32 characters, each followed by two base32 Check_Letters (page design D6). The typed lines are validated per line against the Check_Letters before they ever become input bytes; a passing batch decodes to the page's envelope bytes, which enter the pipeline at the kind branch. The UI states the 4,096-byte limit in one plain line wherever typing is offered.

### Restore state machine

The kind branch sits between Rebuilding and NeedsPassphrase: `rebuildPage` returns `{ data, kind }`; a "share" kind collects rebuilt Shares until Threshold_k and then calls Split's `combine`; an "envelope" kind skips combine entirely and enters NeedsPassphrase with the envelope. The diagram labels the two paths.

```mermaid
stateDiagram-v2
    Idle --> Collecting
    Collecting --> Rebuilding
    Rebuilding --> Collecting
    Rebuilding --> Branch
    state Branch {
        [*] --> KindShare
        [*] --> KindEnvelope
    }
    Branch --> NeedsPassphrase
    NeedsPassphrase --> Unlocked
    NeedsPassphrase --> Error
    Collecting --> Error
    Rebuilding --> Error
    Idle --> Error
    Error --> Collecting
```

Branch detail: a kind "share" result from `rebuildPage` collects rebuilt Shares until Threshold_k are met, then calls `combine` before NeedsPassphrase; every Share has Threshold_k ≥ 2, so at least two Share pages are always required on this path. A kind "envelope" result (the one-page unsplit backup) skips `combine` entirely and goes straight to NeedsPassphrase with the rebuilt envelope.

Transition table (`√` permitted, blank impossible):

| From \ to | Idle | Collecting | Rebuilding | NeedsPassphrase | Unlocked | Error |
|---|---|---|---|---|---|---|
| Idle | | √ | | | | √ |
| Collecting | | | √ | | | √ |
| Rebuilding | | √ | | √ (both kind paths) | | √ |
| NeedsPassphrase | | | | | √ | √ |
| Unlocked | | | | | | |
| Error | | √ | | | | |

Unreachable Unlocked is enforced by construction, not by convention: `Unlocked` has exactly one incoming transition, `NeedsPassphrase → Unlocked`, and that transition is only issued by the single code path that just received a verified Passphrase result from `unseal`. The transition function is a frozen map of frozen sets; attempting an unlisted transition throws `IllegalTransitionError` (internal, never surfaced as user-facing text). All state transitions emit a new Progress_Object snapshot (Requirement 9.1).

### Per-state UI (ASCII mockups)

Look per `.kiro/steering/style.md`: warm paper tones, ink-dark text, serif headings with an engraved feel, large touch targets (≥ 44 × 44 CSS px), readable in black and white, plain calm voice, jargon explained in one line. The Collecting state explains the word "chunk" in one line, per Requirement 10.2's jargon rule. Terminology: "sheet x of y" is the physical printed page; "page x of y" is which Share of the set. A large backup has two Erasure_Groups across up to 22 sheets.

**Idle** — choose an input path, screen-reader labels on all three:

```
┌──────────────────────────────────────────────┐
│           Vellum — Restore a backup          │  serif, engraved
│                                              │
│  How to read this: hold your phone over a   │  Rosetta-stone
│  printed sheet, or type what the page says. │  "how to read" panel
│                                              │
│  ┌────────────────────────────────────────┐ │
│  │           📷  Use the camera           │ │  ≥44px target
│  └────────────────────────────────────────┘ │
│  ┌────────────────────────────────────────┐ │
│  │    📄  Upload photos or a PDF file     │ │
│  └────────────────────────────────────────┘ │
│  ┌────────────────────────────────────────┐ │
│  │   ⌨  Type the page by hand (fallback)  │ │
│  └────────────────────────────────────────┘ │
└──────────────────────────────────────────────┘
```

**Collecting** — live progress, per-page per-group counts, both sheet and page counts, damage within limits noted:

```
┌──────────────────────────────────────────────┐
│        Scanning your pages…                  │
│                                              │
│  pages found: 2 of 3                         │
│  page 1: sheets 1–22 of 22                    │
│  page 2: sheets 1–14 of 14                    │
│                                              │
│  A chunk is one block of the page's code —   │
│  a square code on the sheet you scanned.     │
│                                              │
│  page 1, group 1: 20 of 20 chunks — full     │
│  page 1, group 2: 55 of 59 chunks,           │
│    repair possible                           │
│  page 2, group 1: 14 of 20 chunks,           │
│    repair possible                           │
│  page 3, group 1: 0 of 20 chunks             │
│                                              │
│  Keep scanning, or rescan a faint corner.     │
│                                              │
│  ┌────────────────────┐ ┌─────────────────┐ │
│  │   ⏸ Pause camera    │ │  ✕ Stop scanning │ │
│  └────────────────────┘ └─────────────────┘ │
└──────────────────────────────────────────────┘
```

**Rebuilding** — brief, automatic, no user action needed:

```
┌──────────────────────────────────────────────┐
│        Rebuilding your pages…                 │
│                                              │
│  ▸ page 1 rebuilt — this is a share page    │
│  ▸ page 2 rebuilding… (2 groups, part 2)     │
│  ○ page 3 waiting for more chunks             │
│                                              │
│  (This happens on its own — nothing to do.)   │
└──────────────────────────────────────────────┘
```

**NeedsPassphrase** — one input, show/hide toggle, re-entry unlimited:

```
┌──────────────────────────────────────────────┐
│        Almost there                           │
│                                              │
│  Type the passphrase you chose when you      │
│  sealed this secret.                          │
│                                              │
│  ┌──────────────────────────────┐ ┌───────┐ │
│  │ passphrase ················· │ │ Show  │ │
│  └──────────────────────────────┘ └───────┘ │
│                                              │
│  ┌────────────────────────────────────────┐ │
│  │              Unlock                     │ │
│  └────────────────────────────────────────┘ │
│                                              │
│  Your pages stay scanned if you need to      │
│  try again.                                  │
└──────────────────────────────────────────────┘
```

**Unlocked** — secret concealed until held, timers and wipe visible:

```
┌──────────────────────────────────────────────┐
│        Unlocked — carefully now              │
│                                              │
│  ┌────────────────────────────────────────┐ │
│  │   ●●●●●●●●●●●●●●●●●●●●●  (concealed)   │ │
│  │   ▸ hold to reveal  (hides in 15s)      │ │
│  └────────────────────────────────────────┘ │
│                                              │
│  ┌──────────────┐ ┌──────────┐ ┌──────────┐ │
│  │  ⧉ Copy       │ │ ◔ 30s    │ │  ✕ Wipe  │ │
│  │  (clears in   │ │ clip-    │ │  now     │ │
│  │   30 seconds) │ │ board    │ │          │ │
│  └──────────────┘ └──────────┘ └──────────┘ │
└──────────────────────────────────────────────┘
```

**Error** — one sentence, one cause, a way back that keeps progress:

```
┌──────────────────────────────────────────────┐
│        Something didn't match                 │
│                                              │
│  That passphrase doesn't unlock this page,    │
│  or the page is damaged. Check for typos or   │
│  try another page.                           │
│                                              │
│  ┌────────────────────────────────────────┐ │
│  │  ← Back to scanning (keeps your pages)   │ │
│  └────────────────────────────────────────┘ │
└──────────────────────────────────────────────┘
```

**Text_Fallback entry** (reached from Idle or Collecting; offered only for unsplit backups of 4,096 bytes or less, stated in one plain line):

```
┌──────────────────────────────────────────────┐
│        Type the page by hand                  │
│                                              │
│  Typing works only for backups that were      │
│  not split and are 4,096 bytes or less.       │
│                                              │
│  Type every line from the typing sheets,     │
│  including the two check letters at the end. │
│                                              │
│  001  QkZUeHl6bW5vc3R2dXdlcnR0eXl6  K7   ✓   │
│  002  2wPvXhQ3rT3aZm9yZ2V2aHlqdWts  M2   ✓   │
│  003  ·································      │
│                                              │
│  ┌────────────────────────────────────────┐ │
│  │           Check this batch               │ │
│  └────────────────────────────────────────┘ │
└──────────────────────────────────────────────┘
```

## Components and Interfaces

### Module layout

- `src/restore/session.ts` — `RestoreSession`, the orchestrator: owns the state machine, drives the pipeline (including the kind branch), exposes the public API.
- `src/restore/state-machine.ts` — the frozen transition map, `transition(from, event)` returning the next state or throwing `IllegalTransitionError`. Pure, no I/O.
- `src/restore/chunk-store.ts` — Chunk collection: VLP1 parse and checksum verification at intake, dedup by (page, group, chunk index) with content-hash comparison, foreign-set rejection, duplicate-conflict resolution, damaged/known-missing counting per group. Pure state logic.
- `src/restore/inputs/scanner.ts` — camera adapter: `getUserMedia`, `BarcodeDetector` feature detection, vendored QR fallback.
- `src/restore/inputs/upload.ts` — file picker adapter: photo decode, vendored pdf.js page rendering to canvas, then the shared QR decode path.
- `src/restore/inputs/text-fallback.ts` — typed-entry validation of 32-character base64 lines against the page design's D6 Check_Letters, exact mismatch message, batch commit.
- `src/restore/reveal.ts` — `RevealController`: hold/tap reveal, 15 s auto-hide, copy with 30 s clipboard clear, wipe-now, no persistence.
- `src/restore/progress.ts` — `Progress_Object` snapshot builder (read-only plain data, per-group fields).
- `src/restore/errors.ts` — Restore's own three error classes and the re-export/alias of Seal's, Split's and the Page module's classes by message identity.
- `src/restore/constants.ts` — Restore's own timers only (reveal 15 s, clipboard 30 s); all page constants (payload size, parity ratio, group cap, sheet counts) belong to `src/page/constants.ts` and are read from chunk headers, never redefined here.
- `src/restore/index.ts` — public API surface.

Each has a matching test file under `tests/restore/` (with `tests/restore/inputs/` for the three adapters), per the steering rule that every module in `src/` has a matching test in `tests/`.

### Public API

```typescript
import type { PageSet, PageInputKind } from '../page';
import { rebuildPage } from '../page';
import { combine } from '../split';
import { unseal } from '../seal';

export type RestoreState =
  | 'Idle' | 'Collecting' | 'Rebuilding'
  | 'NeedsPassphrase' | 'Unlocked' | 'Error';

export interface GroupProgress {
  readonly chunksReceived: number;   // accepted chunks in this (page, group)
  readonly chunksMissing: number;    // expected minus accepted
  readonly repairLimit: number;     // the group's parity count, from chunk headers
  readonly repairPossible: boolean; // missing ≤ limit
}

export interface PageProgress {
  readonly sheetsFound: number;     // sheets of this page with ≥1 accepted chunk
  readonly groups: ReadonlyMap<number, GroupProgress>; // group index → progress
}

export interface ProgressObject {
  readonly chunksReceived: number;               // total across all pages
  readonly pages: ReadonlyMap<number, PageProgress>; // page → progress
  readonly pagesFound: number;                  // pages with ≥1 accepted chunk
  readonly pagesRebuilt: number;
  readonly shareCountN: number | null;          // from chunk headers, null until known
  readonly damagedChunkCount: number;           // checksum-failed or conflicting
  readonly state: RestoreState;
}

export interface RestoreSessionCallbacks {
  onProgress(snapshot: ProgressObject): void;
  onStateChange(state: RestoreState): void;
  onForeignChunkRejected(): void;        // MixedSetsError notice, collection continues
  onRebuilt(page: number, kind: PageInputKind): void;
}

export class RestoreSession {
  constructor(
    callbacks: RestoreSessionCallbacks
  );   // imports the real page, split and seal modules directly

  start(): void;                                     // Idle → Collecting
  collectChunk(chunkBytes: Uint8Array): void;         // a raw VLP1 chunk, any source, any order
  collectText(text: string): TextLineResult[];       // Text_Fallback entry, per-line results
  submitPassphrase(passphrase: string): Promise<boolean>; // true → Unlocked
  getProgress(): ProgressObject;                     // read-only snapshot
  goBackToCollecting(): void;                        // Error → Collecting, keeps chunks
}

export interface RevealController {
  reveal(): void;          // only valid in Unlocked
  hide(): void;
  copy(): Promise<void>;   // 30 s clipboard clear timer
  wipe(): void;            // zero-fill + drop all secret material now
}
```

`collectChunk` takes the raw VLP1 bytes exactly as decoded from a QR symbol; the store parses the header (Page_Set_Id, k, n, Share_Index, group index, chunk index, data count, parity count, payload length) and verifies the 4-byte truncated SHA-256 Chunk_Checksum, so Chunks from camera, upload and typed text combine identically. `rebuildPage` is the Page module's real operation: `rebuildPage(chunks: Uint8Array[]): Promise<{ data: Uint8Array; kind: PageInputKind }>`. `submitPassphrase` resolves `false` (displaying Seal's `WrongPassphraseError` message unchanged, staying in `NeedsPassphrase`) and resolves `true` only after `unseal` returns a Secret that passes Seal's Integrity_Wrapper verification — the sole trigger of the `NeedsPassphrase → Unlocked` transition. `collectText` returns per-line results so the UI can mark exactly the offending line.

### Pipeline detail

1. **Normalize** (inputs): each decoded QR symbol is a raw VLP1 Chunk (full chunks are 284 bytes: 24-byte header + 256-byte payload + 4-byte checksum, QR version 13 at level M); the store parses and verifies it. Unparseable symbols or checksum failures are known-missing, not errors (page design, Data Models). Typed lines are validated per line against the D6 Check_Letters before decoding; a passing batch decodes to envelope bytes and joins the pipeline at the kind branch.
2. **Collect** (`chunk-store`): accept Chunk; reject a foreign Page_Set_Id with the `MixedSetsError` message (notice, not a state change); dedup by (page, group, chunk index) — identical content hash is a no-op; a differing content hash keeps the copy passing its Chunk_Checksum and counts the other as damaged. Expected counts per group come from the headers' data count + parity count; each group's Repair_Limit is its parity count (~30%, at least 2). A large backup has two groups spread across up to 22 sheets.
3. **Rebuild** (session): when a Page's every Erasure_Group is complete or missing no more than that group's parity count, call `rebuildPage(chunks)` with that Page's accepted Chunks, automatically; the Page module returns `{ data, kind }`. A group over its limit surfaces the Page module's `TooDamagedError`.
4. **Kind branch**: kind "share" → collect rebuilt Shares until Threshold_k are met, then call Split's `combine` (`NotEnoughPagesError`, `DamagedPageError`, `MixedSetsError` propagate with their exact messages). Kind "envelope" → skip combine; the rebuilt Ciphertext_Envelope goes straight to the passphrase step. A one-page unsplit envelope (kind "envelope") skips combine and goes straight to the passphrase step.
5. **Unseal**: `NeedsPassphrase` is entered once the branch has produced a Ciphertext_Envelope; `sealModule.unseal(envelope, passphrase)` (Seal's real `unseal`) either yields the verified Secret (→ `Unlocked`) or throws (message shown, state preserved).
6. **Reveal** (`reveal.ts`): concealed by default; hold/tap to reveal; auto-hide 15 s; copy clears clipboard at 30 s; wipe-now clears everything; nothing persisted.

### Read-only Progress_Object

Built by `progress.ts` after every accepted, damaged or rejected Chunk and on every state change. It is a frozen plain-data snapshot: totals, a per-page map (sheets found, per-group chunks received / missing / repairLimit / repairPossible), and the state name. It contains no Secret, Passphrase, Share payload or Ciphertext_Envelope bytes (Requirement 9.2), and its `chunksReceived`, `pagesFound` and `pagesRebuilt` are monotone non-decreasing by construction — the store only increments counters, never decrements (Requirements 2.4, 9.3). Each group's `repairLimit` is the parity count from that group's chunk headers; `repairPossible` is `missing ≤ limit`.

## Data Models

### Chunk (VLP1, per the page design's Data Models)

The collected unit is the raw VLP1 byte string; the parsed view Restore reads:

```
{
  pageSetId:  Uint8Array  // 8 bytes: the Share's Set_Id, or 8 fresh bytes per envelope render
  thresholdK: number       // 1 byte, 1..255 (1 for an envelope input)
  shareCountN: number      // 1 byte, 1..255 (1 for an envelope input)
  shareIndex: number       // 1 byte, 1..n (0 for an envelope) — the Page
  groupIndex: number       // 1 byte, 0..254
  chunkIndex: number       // 2 bytes, big-endian, unique within the group
  dataCount:  number       // 2 bytes, big-endian — data chunks in this group
  parityCount:number       // 2 bytes, big-endian — the group's Repair_Limit
  payload:    Uint8Array   // 256 bytes for full chunks; the group's final data chunk may be shorter
  checksum:   Uint8Array   // 4 bytes, first 4 of SHA-256 over header + payload
}
```

A full Chunk is 284 bytes (24 + 256 + 4), encoded as one QR code, version 13 at level M (69 × 69 modules). Expected chunks per group = dataCount + parityCount; the group is complete or repairable while missing ≤ parityCount.

### Chunk_Store invariants

- Keyed by `(shareIndex, groupIndex, chunkIndex)` — the page, the Erasure_Group, and the position within it; value is the accepted Chunk plus a set of conflicting-rejected contents (counted as damaged).
- `chunksReceived` counts distinct accepted keys; duplicates (same key, same content hash) do not increment anything.
- Chunks that fail their Chunk_Checksum, or are too short to parse, are known-missing and counted against that group's Repair_Limit — never an error by themselves (page design, Error Handling).
- Foreign Page_Set_Id (≠ the first accepted Set_Id) is never stored; a rejection counter increments instead, and the `MixedSetsError` sentence is shown as a notice.
- Expected chunk count per group and the per-group Repair_Limit come from the chunk headers (data count + parity count, parity = limit, ~30%, at least 2); a large backup spans two groups over up to 22 sheets.

### Error taxonomy (one message per failure type, no overlaps)

Every failure type maps to exactly one user-facing sentence and one error class. The Page, Seal and Split message strings are reused verbatim, character for character, so a user cannot tell which module produced the sentence.

| # | Condition | Error class | userMessage (exact) |
|---|---|---|---|
| 1 | `unseal` fails (wrong passphrase or CBC/wrapper damage) | `WrongPassphraseError` (Seal, re-exported) | "That passphrase doesn't unlock this page, or the page is damaged. Check for typos or try another page." |
| 2 | Foreign Chunk or Page received (Page_Set_Id mismatch, chunk level), or rebuilt Shares from two Share_Sets at combine | `MixedSetsError` (Split, re-exported; Page uses the same sentence) | "These pages are from different backups and cannot be combined." |
| 3 | Fewer than Threshold_k pages rebuilt when combine attempted | `NotEnoughPagesError` (Split) | "Not enough pages. You need [k] pages to unlock this backup; only [count] were provided." |
| 4 | Too few valid pages remain after damaged shares are skipped at combine | `DamagedPageError` (Split) | "One of the pages is damaged or unreadable. Check that it was scanned cleanly." |
| 5 | An Erasure_Group exceeds its Repair_Limit (more missing than its parity count) | `TooDamagedError` (Page, re-exported) | "Too much of this page set is missing or damaged. Rescan or reprint the affected sheets." |
| 6 | Envelope input below the 16-byte floor, or rebuilt input with neither `VLS1` nor `Salted__` magic | `NotASealedPageError` (Page) | "That backup is not a valid sealed page." |
| 7 | Over-size Share input at rebuild | `BackupTooLargeError` (Page) | "That backup is too large to print. Seal a smaller secret or split it first." |
| 8 | Text_Fallback line fails its check letters | `LineMismatchError` (Restore) | "That line doesn't match its check letter. Check for typos and retype the line." |
| 9 | Photo/PDF unreadable (no QR symbols, corrupt PDF, blank render) | `UnreadablePageError` (Restore) | "That file can't be read. Try a clearer photo or a different page." |
| 10 | Camera unavailable or permission denied | `CameraUnavailableError` (Restore) | "The camera isn't available. Allow camera access, or use upload or typing instead." |
| 11 | Illegal state transition attempted (internal) | `IllegalTransitionError` (never surfaced) | — (caught internally; user sees state unchanged) |

Overlap audit: chunk-level foreign-set rejection reuses `MixedSetsError`'s sentence (row 2), the same sentence Split uses at combine, so "pages from different backups" has one user meaning at both pipeline points. `DamagedPageError` (row 4) applies only at combine — too few valid pages after damaged-share skipping — while excess per-group chunk damage is the Page module's `TooDamagedError` (row 5), a distinct failure with a distinct sentence. Restore owns exactly three rows (8, 9, 10: line mismatch, unreadable file, camera unavailable); every other row is a real class from Page, Split or Seal. No failure type has two messages; no message serves two distinct failure types. None of the user-facing messages contains "QR", "chunk" (unexplained), "PBKDF2", "Lagrange", "Set_Id", hex or byte values (Requirement 10.2).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Confluence of collection

*For any* multiset of valid VLP1 Chunks (with arbitrary duplication, including conflicting duplicates, from any input source), and *for any* ordering in which they are collected, the resulting Chunk_Store state (accepted keys, damaged counts, pages found) is identical to that of any other ordering, with conflicting duplicates always resolved to the copy that passes its Chunk_Checksum.

**Validates: Requirements 1.4, 2.1, 2.2, 2.3, 12.1**

### Property 2: End-to-end damage tolerance

*For any* Fake_Data secret, any valid (k, n), and any damage pattern with at most each Erasure_Group's parity count of missing Chunks in every group of every Page (the per-group Repair_Limit, self-described in the chunk headers) and at most Share_Count_n minus Threshold_k entire Pages dropped, seal → split → render real Pages → collect the surviving Chunks in random order → `rebuildPage` → kind branch (combine when share) → unseal returns the exact original secret bytes.

**Validates: Requirements 4.1, 4.2, 4.3, 12.2**

### Property 3: Excess damage fails clearly

*For any* valid backup and any damage pattern exceeding the limits of Property 2 (more Chunks missing than some group's parity count, or more than n − k Pages dropped), the restore pipeline throws `TooDamagedError` (group over limit) or `NotEnoughPagesError`/`DamagedPageError` (pages) with its exact userMessage, and never returns any Share, Ciphertext_Envelope, or Secret bytes — in particular, never a wrong Secret.

**Validates: Requirements 4.4, 12.3**

### Property 4: Wrong passphrase never returns data

*For any* Fake_Data secret and any passphrases p1 ≠ p2, restoring with p2 after sealing with p1 keeps the session in `NeedsPassphrase`, displays exactly Seal's `WrongPassphraseError` message, and produces no Secret material in any output, callback, or Progress_Object field.

**Validates: Requirements 6.2, 12.4**

### Property 5: Mixed backups rejected

*For any* two Share_Sets with different Set_Ids, collecting Chunks from both sets triggers the exact `MixedSetsError` message at the chunk level (and at combine, if rebuilt Shares from both are presented), adds none of the foreign Chunks to the current collection, and preserves every previously accepted Chunk.

**Validates: Requirements 5.1, 5.2, 5.3, 12.4**

### Property 6: Text fallback catches single-character errors

*For any* valid typing-sheet line (32 base64 characters followed by the two base32 Check_Letters per page design D6: `v = (Σ_i b_i · ((i mod 5) + 1)) mod 1024`, emitted as `ALPH[v >> 5] ALPH[v & 31]`, RFC 4648 base32 alphabet without 0 and 1), changing exactly one character causes the line to be rejected with the exact `LineMismatchError` message: "That line doesn't match its check letter. Check for typos and retype the line." Typing is exercised only for unsplit backups of 4,096 bytes or less, matching the real typing sheets.

**Validates: Requirements 1.3, 12.5**

### Property 7: Progress is monotone

*For any* sequence of Chunk events (accepted, duplicated, damaged, foreign, conflicting), every field of the Progress_Object either changes in the direction of progress or not at all: `chunksReceived`, `pagesFound` and `pagesRebuilt` never decrease, per-group `chunksReceived` never decrease, and the state name only advances along permitted transitions.

**Validates: Requirements 2.4, 9.1, 9.3, 12.6**

### Property 8: Unlocked is unreachable without a verified passphrase

*For any* sequence of API events (start, collectChunk, collectText, submitPassphrase with wrong values, goBackToCollecting, foreign chunks, arbitrary timers), the session never enters `Unlocked` unless some `submitPassphrase` call returned true after a verified `unseal`; and any attempted illegal transition throws `IllegalTransitionError` and leaves the state unchanged.

**Validates: Requirements 8.1, 8.2**

**Redundancy check (property reflection):** the source-agnostic confluence criterion (1.4) and the per-criterion order rules (2.1–2.3) were merged into Property 1, with conflicting-duplicate resolution (2.2) folded in as a generator feature rather than a separate property. The auto-rebuild trigger (4.1) and within-limit skip (4.2) are subsumed by Property 2. The progress monotonicity criteria (2.4 and 9.3) are one property (7). Each remaining property validates a distinct behavior: collection confluence, damage tolerance, excess-damage failure, wrong-passphrase safety, set-mixing rejection, text validation, progress monotonicity, and state-machine reachability. None implies another.

## Error Handling

All failures surface through the taxonomy table: exactly one plain-language sentence per failure type, reusing the Page, Seal and Split exact strings verbatim where the failure originates there. Foreign-chunk rejection is a persistent inline notice (state stays `Collecting`, already-accepted Chunks are untouched, Requirement 5.3). A wrong passphrase keeps the session in `NeedsPassphrase` with collection intact, so unlimited re-entry costs nothing (Requirement 6.3). Any `Error` state offers the single "back to scanning" control that returns to `Collecting` with all valid Chunks preserved (Requirement 8.3). The state machine makes illegal transitions throw internally and show the state unchanged — the UI can therefore never combine before validation or show a Secret before unlock. No error message, log line, URL or storage write ever contains the Secret, Passphrase, Share payload or Ciphertext_Envelope bytes (Requirements 7.4, 10.2). On tab reload or close, all in-memory Secret and Passphrase material is dropped without persisting (Requirement 7.5); the wipe strategy is in Decisions.

### Limitation: Restore cannot distinguish a wrong passphrase from page damage

This is inherited from Seal by design: the `WrongPassphraseError` message already covers both, and Restore adds no hints, timing detail or partial output (Requirement 6.2). Rate-limiting of passphrase attempts is deliberately absent: PBKDF2 at 600,000 iterations is the only cost, and adding lockouts would leak attempt-state and harm legitimate recovery.

### Limitation: envelope and share kinds cannot be mixed

The kind branch reads the first rebuilt page's kind; a backup is either split (all pages are Shares of one Share_Set) or unsplit (one envelope page). Chunks carry n and Share_Index in every header, so a mixed pile is caught at collection by the Page_Set_Id and header-agreement rules before the branch is ever reached.

## Decisions (defaults chosen in this design)

1. **Reveal auto-hide: 15 seconds.** After the user stops holding/tapping the reveal control, or after 15 s of continuous reveal, the Secret re-conceals. (Requirements 7.2 defaults confirmed.)
2. **Clipboard clear: 30 seconds.** Copy writes the Secret; a 30 s timer overwrites the clipboard with an empty string and clears it again on visibility change. Timer is cancelled and re-run if wiped earlier.
3. **PDF parsing: vendored pdf.js**, each page rendered to a canvas at 2× scale, then the same QR decode path as photos. Vendored (committed to the repo) so no runtime network load; pdf.js is Apache-2.0, jsQR is MIT — both pass the dependency rule.
4. **Camera decoding: `BarcodeDetector` feature detection** (`'BarcodeDetector' in window` plus a `getSupportedFormats` probe), falling back to the vendored jsQR. Both paths make zero network requests.
5. **Chunk dedup: (shareIndex, groupIndex, chunkIndex) key, content hash compare.** SHA-256 of the raw VLP1 bytes, in-memory only. Equal hash → no-op; differing hash → the copy passing its Chunk_Checksum is kept, the other counted damaged. Unparseable or checksum-failed Chunks are known-missing, counted against the group's limit.
6. **Per-group Repair_Limit = the group's parity count** (about 30% of the group, always at least 2), exactly as the page design's D5 defines it — self-described in every Chunk header as the data count + parity count pair, never a Restore constant. A large backup has two Erasure_Groups spread across up to 22 sheets; the Progress_Object reports `repairPossible` per group from these header values.
7. **Real Page module API.** Restore imports the real `src/page` operations: `renderPage(input)` (used only in tests to produce real sheets) and `rebuildPage(chunks: Uint8Array[]): Promise<{ data: Uint8Array; kind: 'share' | 'envelope' }>`. The Chunk is the real VLP1 byte string (284-byte full chunks, QR version 13 level M, 4-byte truncated SHA-256 checksum); page headers carry Page_Set_Id, Threshold_k, Share_Count_n, Share_Index, group index, data count and parity count. No adapter layer stands between Restore and the page module.
8. **Kind branch after rebuild.** `rebuildPage`'s returned kind drives the pipeline: "share" collects to Threshold_k and calls Split's `combine`; "envelope" skips combine and enters NeedsPassphrase directly with the envelope. A one-page backup exists only as the unsplit envelope (kind "envelope"), which skips combine; every Share has Threshold_k ≥ 2, so a single-Share combine never occurs. The branch is exposed as distinct transitions from Rebuilding so the state diagram shows both paths.
9. **Wiping strategy:** zero-fill (`fill(0)`) every `Uint8Array` holding Secret, Passphrase, Share or envelope bytes, then drop all references (session fields nulled, closures discarded), cancel timers, clear the clipboard if a copy is pending, and rely on no persistence anywhere — no localStorage, sessionStorage, IndexedDB, URL or log writes exist in the module at all. On `wipe()` and on page unload (`visibilitychange`/`beforeunload`), the same routine runs.
10. **NeedsPassphrase entry:** triggered once, when the branch produces a Ciphertext_Envelope (rebuilt Pages meeting Threshold_k, or the single envelope Page); additional Pages collected afterward are accepted and can replace damaged ones, but the passphrase step is not re-asked.
11. **Text fallback batching:** lines are validated one at a time as typed (per-line feedback against page design D6's Check_Letters), and a batch is committed only when every line in it passes; a passing batch decodes to the envelope bytes and enters the pipeline at the kind branch. Typing is offered only for unsplit backups of 4,096 bytes or less, stated in one plain line in the UI.
12. **Timer values (15 s, 30 s) live in one constants file** (`src/restore/constants.ts`) so the later damage-simulator demo can adjust them in one place; every page-side constant (payload size, parity ratio, group cap, chunks per sheet) belongs to `src/page/constants.ts` and is read from chunk headers, never duplicated in Restore.

## Testing Strategy

- **Property-based (fast-check), minimum 100 iterations each**, tagged `**Feature: restore, Property {number}: {property_text}**` per the design properties. Sheets come from the **real page module**: split Fake_Data secrets from `data/sample-secrets.json` through the real Split, render real Sheets through the real `renderPage`, and the damage generator drops Chunks per group:
  - P1 confluence: generators produce random valid Chunk multisets from real rendered sheets (with conflicting duplicates), shuffled and re-shuffled; assert identical store snapshots.
  - P2 end-to-end: run the real Seal `seal`, real Split `split`, real `renderPage`; damage at most each group's parity count of Chunks per group and at most n − k Pages; collect in random order, `rebuildPage`, branch, combine, unseal; assert exact original secret bytes.
  - P3 excess damage: same pipeline with beyond-limit damage (a group over its parity count, or too many Pages dropped); assert the exact `TooDamagedError` / `NotEnoughPagesError` / `DamagedPageError` message and that no Secret/envelope bytes escape.
  - P4 wrong passphrase: assert state stays `NeedsPassphrase`, message equals Seal's exact string, no Secret material in outputs.
  - P5 mixed sets: two splits of different fake secrets rendered through the real page module; assert the exact `MixedSetsError` message at both chunk and combine level, foreign chunks absent, accepted chunks intact.
  - P6 text fallback: real D6 check-letter generator over valid 32-character base64 lines from real typing sheets (inputs ≤ 4,096 bytes), one-character mutation; assert the exact line-mismatch message.
  - P7 monotone progress: random event sequences; assert counters (totals and per-group) never decrease and snapshots contain no secret material.
  - P8 state machine: random event sequences; assert `Unlocked` only after a verified passphrase, and illegal transitions throw.
- **Unit (example):** state-machine transition table exhaustively (every legal transition, both kind paths, and a sample of illegal ones), chunk-store dedup/conflict/foreign/known-missing cases, VLP1 header parsing at intake, progress message formatting ("page 2, group 1: 14 of 20 chunks, repair possible", "pages found: 2 of 3", "page 1: sheets 1–22 of 22"), reveal-controller timers with fake timers, error rendering shows exactly one message, per-line text feedback.
- **Integration (2–3 examples each):** both decoder paths (BarcodeDetector stub and vendored decoder) on synthetic camera frames carrying real version-13 QR chunks; a photo and a small PDF through the full pipeline; full seal→split→page(render+rebuild)→restore→unseal at the boundary configurations (k = n = 2, k = 3 of n = 5, single-page unsplit envelope via the kind branch).
- **Smoke:** no-network run with stubbed `fetch`/`XMLHttpRequest` over an entire restore session (Requirement 11.1); post-run scan asserting localStorage, sessionStorage, IndexedDB, URL and console contain no secret material (Requirements 7.4, 7.5); commit-hook test for real-key patterns (Requirement 11.3).
- **Data policy:** all Secret material in tests comes from `data/sample-secrets.json` or clearly labelled fake generated bytes (Requirement 11.2).
- **Manual a11y checklist** (Requirement 10): 44 × 44 px targets, keyboard operability, screen-reader labels, contrast in black and white — reviewed per state mockup above.

## Open Issues

- The page design's Decisions D1–D12 are treated as authoritative and confirmed here; a final cross-spec audit before implementation should still diff this document's chunk-format summary, per-group limit description and error strings against `.kiro/specs/page/design.md` character for character, since Restore re-exports those classes and strings verbatim.
- `BarcodeDetector` support varies by browser and version; the fallback path must be exercised on every target browser in the compatibility pass.
- The 15 s / 30 s timers are defaults, adjustable in `constants.ts`; the damage-simulator demo (built later) may recommend different values, which would be a one-file change.
- Clipboard clearing cannot be guaranteed on all mobile browsers after tab switch; the design accepts a best-effort clear plus the always-visible wipe-now control as the mitigation.
- The damage-simulator demo will consume the Progress_Object's new per-group fields; a final check should confirm the demo's needs are fully covered by the `GroupProgress` shape.
