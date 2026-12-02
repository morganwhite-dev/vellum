# Design Document: Page

## Overview

Page is Vellum's printing half. It turns one Share (Split module, VLS1) or one unsplit Ciphertext_Envelope (Seal module, `Salted__`) into print-ready US Letter Sheets that carry the data as QR-coded Chunks plus erasure parity, so a stained or torn sheet still decodes. Every Sheet explains itself in plain English, so a stranger in 30 years can recover the backup without guessing. Page never sees the Passphrase or plaintext; the Page_Input is opaque bytes, read only for the Share header fields the panel needs.

Goals:

- Render any supported Page_Input (16 bytes to a maximum-size Share) into a Page_Set whose Chunks rebuild the exact input bytes.
- Survive up to Repair_Limit missing or damaged Chunks per Erasure_Group via systematic Reed-Solomon over GF(256), reusing `src/split/gf256.ts`.
- Make every Sheet self-explaining, black-and-white printable, and fully offline.
- Property-based tests for round-trip, erasure tolerance, corruption detection, mixed-set rejection, layout bounds, and text-fallback integrity, per `.kiro/steering/tech.md`.

Non-goals (handled by other specs):

- Encrypting secrets (Seal), splitting envelopes into Shares (Split), scanning and typing back (Restore).
- QR decoding; the vendored library is generation-only (Requirement 11.2).
- PDF export; Sheets are self-contained SVG / print stylesheets, and PDF pipelines belong to Restore if ever needed.

## Architecture

The module is a render pipeline and a rebuild pipeline, both behind one public API. The pipeline stages are deliberately separate files so the chunker, the erasure math, the binary format, the QR encoding, and the sheet geometry can each be tested alone. All randomness comes from `crypto.getRandomValues` (Requirement 2.3, 10.2); all hashing uses WebCrypto `crypto.subtle` (Requirement 10.2); the module makes zero network requests (Requirement 10.1).

Render data flow: Page_Input → sniff kind (VLS1 magic = Share, `Salted__` = envelope) → derive Page_Set_Id (the Share's Set_Id, or 8 fresh bytes for an envelope) → slice into 256-byte Data_Chunks → plan Erasure_Groups (≤ 255 chunks each) → compute Parity_Chunks → wrap every Chunk in the VLP1 binary format with truncated SHA-256 checksums → assign Chunks to Sheets (≤ 24 per Sheet) → emit self-contained SVG Sheets (QR grid, How_To_Read_Panel, footer), plus dedicated Text_Fallback typing sheets appended after the QR sheets when the input is ≤ 4,096 bytes.

Rebuild data flow: Chunks (any order) → parse VLP1 and verify each checksum, treating failures and unparseable chunks as known-missing → confirm one common Page_Set_Id (else `MixedSetsError`) → per Erasure_Group, confirm enough surviving chunks to equal the data count → solve the GF(256) linear system for the data bytes → concatenate data payloads in chunk-index order → return `{ data, kind }`.

```mermaid
flowchart LR
    A[Page_Input Share or Envelope] -->|renderPage| B[Data_Chunks 256 B]
    B -->|systematic RS over GF256| C[Parity_Chunks ~30%]
    B -->|VLP1 wrap| D[Chunk QRs]
    C -->|VLP1 wrap| D
    D -->|layout 24 per sheet| E[Sheets US Letter]
    E -->|scan / type| F[rebuildPage]
    F -->|checksums, one Set_Id| G{enough chunks per group?}
    G -->|yes| H[GS solve over GF256]
    G -->|no| I[TooDamagedError]
    H -->|concat in index order| A
```

## Components and Interfaces

### Module layout

- `src/page/constants.ts` — named constants: `CHUNK_PAYLOAD_SIZE = 256`, `QR_ERROR_CORRECTION = 'M'`, `CHUNKS_PER_SHEET = 24`, `PARITY_RATIO = 0.30`, `MIN_PARITY = 2`, `GROUP_CHUNK_CAP = 255`, `MAX_INPUT = 100_115` (a maximum-size Share: 100,064-byte envelope + 51-byte VLS1 overhead), `MAX_ENVELOPE = 100_064`, `MIN_INPUT = 16`, `MIN_SHARE = 67`, `TEXT_FALLBACK_MAX = 4096`, `TEXT_LINE_CHARS = 32`, magics `VLP1`, `VLS1`, `Salted__`.
- `src/page/chunker.ts` — input slicing, group planning (data count, parity count per group), chunk-count arithmetic. Pure functions of input length and Parity_Ratio (Requirement 2.4).
- `src/page/erasure.ts` — systematic Reed-Solomon parity generation and rebuild over GF(256), importing `mul`, `inv` from `src/split/gf256.ts`.
- `src/page/chunk-format.ts` — VLP1 encode/parse, truncated-SHA-256 Chunk_Checksum, per-field validation rules (Requirement 4).
- `src/page/qr.ts` — thin wrapper over the vendored generation-only QR library; version selection (smallest version at level M that fits).
- `src/page/layout.ts` — sheet geometry (grid, margins, quiet zones), chunk-to-sheet assignment, "sheet x of y" numbering, overflow assertions (Requirement 5).
- `src/page/panel.ts` — How_To_Read_Panel text assembly (Requirement 7), including the openssl command for envelope inputs.
- `src/page/text-fallback.ts` — base64 line splitting, Check_Letter computation and verification (Requirement 8).
- `src/page/errors.ts` — error classes and the exact plain-language message strings.
- `src/page/index.ts` — public API, pipeline ordering, error mapping.

Each module has a matching test file under `tests/page/`, per the steering rules.

### Public API

```typescript
export type PageInputKind = 'share' | 'envelope';

export interface RenderOptions {
  parityRatio?: number; // default 0.30, minimum as fixed in Decisions
}

export interface Sheet {
  readonly svg: string;        // self-contained, no external references
  readonly sheetIndex: number; // 1-based
  readonly sheetCount: number;
}

export interface PageSet {
  readonly setId: Uint8Array;  // 8 bytes
  readonly sheets: Sheet[];
  readonly dataChunkCount: number;
  readonly parityChunkCount: number;
  readonly groupCount: number;
  readonly kind: PageInputKind;
}

export async function renderPage(
  input: Uint8Array,
  options?: RenderOptions
): Promise<PageSet>;

export async function rebuildPage(
  chunks: Uint8Array[]
): Promise<{ data: Uint8Array; kind: PageInputKind }>;
```

`renderPage` sniffs the kind from the leading magic (`VLS1` = Share, `Salted__` = envelope) and reads only the Share header fields Set_Id, Threshold_k, Share_Count_n, Share_Index for the panel (Requirement 1.3); it never decodes payloads. `rebuildPage` accepts Chunks in any order, de-duplicates by chunk identity, verifies every checksum before reconstruction (Requirement 6.4), and returns the exact original bytes plus the kind so Restore knows whether to call Split's combine or Seal's unseal. Neither function logs input, payload, or derived bytes (Requirement 10.3).

### Sheet wireframe (style per `.kiro/steering/style.md`)

The parchment-and-ledger decoration is applied only to non-data elements: paper tone behind text, ink-dark serif headings, engraved-style rules. QR codes and their quiet zones are pure black on plain white, never touched by decoration (Requirement 9.1).

```text
+========================================================================+
|  VELLUM  (engraved serif)                          page set A3F9-07C2 |
|  Encrypted paper backup  ........................  sheet 2 of 22     |
+========================================================================+
|  +-----------+  +-----------+  +-----------+  +-----------+  +--- ... |
|  |           |  |           |  |           |  |           |          |
|  |  [QR 1]   |  |  [QR 2]   |  |  [QR 3]   |  |  [QR 4]   |          |
|  |           |  |           |  |           |  |           |          |
|  +-----------+  +-----------+  +-----------+  +-----------+          |
|  +-----------+  +-----------+  +-----------+  +-----------+         |
|  |  [QR 5]   |  |  [QR 6]   |  |  [QR 7]   |  |  [QR 8]   |         |
|  +-----------+  +-----------+  +-----------+  +-----------+         |
|    ... 6 columns x 4 rows, 24 QR codes max, quiet zones intact ...    |
|  +-----------+  +-----------+  +-----------+  +-----------+         |
|  |  [QR 21]  |  |  [QR 22]  |  |  [QR 23]  |  |  [QR 24]  |         |
|  +-----------+  +-----------+  +-----------+  +-----------+         |
+------------------------------------------------------------------------+
|  HOW TO READ THIS PAGE  (ink-dark serif, engraved rule)               |
|  This page is an encrypted backup, not the secret itself.             |
|  You need 3 of 5 pages to unlock this backup. This is page 2.         |
|  To restore: install the Vellum app and scan the square codes        |
|  with a phone camera, or type the lettered lines by hand where       |
|  they appear.                                                          |
|  A found page plus the passphrase can be read; keep pages and        |
|  passphrase apart.                                                     |
|  Format VLP1 (pages) / VLS1 (shares)  ........................  v0.1  |
+------------------------------------------------------------------------+
|  (This backup is too large to hand-type. Restore it with the       |
|   Vellum app and the square codes.)                                  |
+------------------------------------------------------------------------+
|  set a3f9-07c2 (hex 6133663930376332)  page 2 of 5   sheet 2 of 22    |
|  Vellum v0.1  .................................  black-and-white ok  |
+========================================================================+
```

Typing sheet (dedicated Text_Fallback sheet, appended after the QR sheets of the same page set, "sheet x of y" continuing the count — this example is sheet 3 of 5 of a small 3-of-5 Share backup: 1 QR sheet + 4 typing sheets):

```text
+========================================================================+
|  VELLUM  (engraved serif)                          page set 8C21-44D0 |
|  TYPING SHEET  ..............................  sheet 3 of 5          |
+========================================================================+
|  TYPE THESE LINES BY HAND  (ink-dark serif, engraved rule)             |
|  Type every line below, including the two check letters at its end.  |
|  This is an encrypted backup, not the secret itself.                  |
|  You need 3 of 5 pages to unlock this backup. This is page 2.         |
|  To restore: install the Vellum app and type the lines from all      |
|  typing sheets of this set, or scan the square codes on the first    |
|  sheet with a phone camera.                                           |
|  A found page plus the passphrase can be read; keep pages and        |
|  passphrase apart.                                                     |
|  Format VLP1 (pages) / VLS1 (shares)  ........................  v0.1  |
+========================================================================+
|  001  QkZUeHl6bW5vc3R2dXdlcnR0eXl6  K7                                |
|  002  2wPvXhQ3rT3aZm9yZ2V2aHlqdWts  M2                                |
|  003  ...                                                              |
|    ... 32 characters + 2 check letters per line, one column,          |
|    up to ~56 lines per sheet ...                                      |
+========================================================================+
|  set 8c21-44d0 (hex 386332312d34346430)  page 2 of 5  sheet 3 of 5    |
|  Vellum v0.1  .................................  black-and-white ok   |
+========================================================================+
```

## Data Models

### Chunk byte layout (VLP1 format)

```
Offset  Size  Field
------  ----  ---------------------------------------------------------------
0       4     magic: ASCII "VLP1"                     fixed constant
4       8     Page_Set_Id                             Share's Set_Id, or 8
                                                      fresh bytes per render
12      1     Threshold_k                             1..255 (1 for envelope)
13      1     Share_Count_n                           1..255 (1 for envelope)
14      1     Share_Index                             1..n (0 for envelope)
15      1     group index                             0..254
16      2     chunk index, big-endian u16             0..254, unique within
                                                      the Erasure_Group
18      2     data count, big-endian u16              chunks of data in
                                                      this group
20      2     parity count, big-endian u16            = group Repair_Limit
22      2     payload length, big-endian u16          1..256 (data) or
                                                      256 (parity)
24      N     payload                                 N bytes
24+N    4     Chunk_Checksum                          first 4 bytes of
                                                      SHA-256 over bytes
                                                      [0, 24+N)
------ ----  ---------------------------------------------------------------
Total   28+N
```

A full data chunk is 24 + 256 + 4 = 284 bytes; each group's final data chunk may be shorter.

Per-field validation on rebuild (Requirement 4.2, 6.4):

- **magic** must be `VLP1`; a mismatch or a chunk shorter than the fixed header is unparseable and counts as known-missing.
- **Page_Set_Id** must match across all surviving Chunks; any disagreement triggers `MixedSetsError`.
- **Threshold_k, Share_Count_n, Share_Index** must agree across Chunks (for a Share input they came from one Share; for an envelope they are 1, 1, 0).
- **group index** must exist in the set; chunk index, data count, and parity count must agree across all surviving Chunks of that group.
- **payload length** must equal the actual payload byte count; for data chunks it must be 256 except the highest chunk index in the group, whose length is derived from the input length and validated exactly.
- **Chunk_Checksum** must equal the truncated SHA-256; a mismatch marks the Chunk known-missing, not an error (Requirement 4.5).

### Erasure construction

Systematic Reed-Solomon over GF(256) with the 0x11B polynomial, per Erasure_Group, one byte position at a time:

1. Let k = data count, m = parity count, k + m ≤ 255.
2. Build the (k+m) × k Vandermonde matrix V at the fixed evaluation points x = 1, 2, …, k+m (the first k+m of 1..255). The matrix — and therefore the parity — depends only on k and m, both carried in every Chunk header, so no randomness is stored anywhere and any reader rebuilds the parity matrix from the public spec alone. Any k rows of a Vandermonde matrix with distinct points are linearly independent, so any k of the k+m output chunks determine the data.
3. Row-reduce the top k rows of V to the identity; apply the same row operations to the bottom m rows. The result is the systematic generator `[I | P]`, where P is the m × k parity matrix.
4. Parity chunk j (byte position t) is `p_j[t] = Σ_i P[j][i] · d_i[t]` in GF(256), where `d_i` are the data chunks. Data chunks appear literally in the output (that is what systematic means), so when every data chunk survives, no coding is needed at all.

Rebuild, per group: the surviving chunks each contribute one row of the code matrix (identity row e_i for data chunk i, P row j for parity chunk j). Collect any k surviving rows, invert the k × k GF(256) matrix by Gaussian elimination (pivot search, `inv` from gf256), and multiply to recover the data bytes of that group. Chunk positions are known from the headers, so the missing positions are known, and with fewer than k survivors the group is unrecoverable (Requirement 3.6). Because Vandermonde guarantees independence, this succeeds for every choice of k survivors — the up-to-m-any-order property. Because the evaluation points are fixed, the parity is fully deterministic: two renders of the same Share produce byte-identical Chunks, and the only random value in any render is the fresh Page_Set_Id of an envelope input (Requirement 2.3).

Group planning: with Parity_Ratio r, a group holds up to `d_max = floor(255 / (1 + r))` data chunks (196 at r = 0.30, since 196 + 59 = 255). Inputs needing more data chunks split into multiple groups with consecutive group indices, each self-describing in its Chunk headers, spread across labelled continuation Sheets. At the default ratio the maximum Share (100,115 bytes, 392 data chunks) needs two groups of 196 + 59, so multi-group rendering is the normal case at the large end of the range, not merely a graceful-degradation path (Requirement 3.3).

### Sheet geometry and capacity

US Letter (215.9 × 279.4 mm), 12.7 mm margins, printable area 190.5 × 254 mm. QR grid: 6 columns × 4 rows = 24 chunks per Sheet (Decision D3). Each grid cell is 31.75 mm wide; a version-13 QR (69 × 69 modules) prints at 27.6 mm plus a 4-module quiet zone (1.6 mm per side), 30.8 mm total, leaving clearance in the cell. Module size 27.6/69 = 0.40 mm ≈ 4.7 printed dots at 300 dpi (0.0847 mm/dot) — comfortably above the ~3-dot-per-module floor for reliable phone-camera scanning of laser prints. Vertical budget: header ~20 mm, panel ~55 mm, footer ~10 mm, leaving ~169 mm for 4 rows of ~42 mm. Typing sheets (Text_Fallback) are dedicated Sheets carrying no QR codes: lines print at ~4 mm line height in one column, up to ~56 lines per sheet.

QR level M byte-mode capacities and module counts, using the official level-M figures (the earlier draft of this design mistakenly quoted level-L capacities — e.g. 425 at V13 and 586 at V16 are level-L numbers — which is what made a 512-byte payload look feasible):

| Version | Capacity (M, byte) | Modules | Chunk it serves | Printed size |
|---|---|---|---|---|
| 3 | 42 | 29×29 | none — the 44-byte minimum chunk (24 + 16 + 4) just overflows it | ~12 mm |
| 4 | 62 | 33×33 | minimum chunk (a 16-byte input) | ~13 mm |
| 5–12 | 62–331 range, smallest fitting | 37–61 | intermediate final data chunks | ~15–24 mm |
| 13 | 331 | 69×69 | every full Data_Chunk and every Parity_Chunk (284 bytes, 47 bytes of headroom) | 27.6 mm |

Per chunk, the wrapper in `qr.ts` selects the smallest version at level M that holds the whole 284-byte (or shorter final) Chunk; within one Page_Set only each Erasure_Group's final Data_Chunk may use a smaller version, and Parity_Chunks are always full.

Chunk-count arithmetic (all pure functions of input length L and Parity_Ratio, Requirement 2.4): data chunks = ceil(L / 256); per group, parity = max(MIN_PARITY, ceil(r · data)); groups split so each group's data+parity ≤ 255; QR sheets = ceil(total chunks / 24); typing sheets, when the input is ≤ 4,096 bytes, continue the sheet count after the QR sheets, with lines = ceil(ceil(L / 3) · 4 / 32) at up to 56 lines per sheet.

Capacity table (default 0.30 parity, 24 chunks/sheet). The largest Share is the 100,064-byte maximum envelope plus 51 bytes of VLS1 overhead (19-byte header + 32-byte Share_Checksum) = 100,115 bytes; the 100,000-byte Secret limit is untouched.

| Input | Bytes | Data chunks | Parity | Groups (data+parity) | QR sheets | + Typing sheets | Total sheets |
|---|---|---|---|---|---|---|---|
| Minimum envelope | 16 | 1 | 2 | 1 group (1+2) | 1 | 1 (1 line) | 2 |
| Text-fallback max | 4,096 | 16 | 5 | 1 group (16+5) | 1 | 4 (171 lines) | 5 |
| Mid-size share | 65,536 | 256 | 78 | 2 groups (128+39 each) | 14 | 0 | 14 |
| Max envelope | 100,064 | 391 | 118 | 2 groups (196+59, 195+59) | 22 | 0 | 22 |
| Max share (envelope + 51) | 100,115 | 392 | 118 | 2 groups (196+59 each) | 22 | 0 | 22 |

Repair_Limit per group: 2 (minimum), 5, 39, 59, 59 respectively. The largest backup is 22 QR sheets (twice the earlier draft's 11, a direct consequence of the corrected level-M capacities forcing a 256-byte payload). Every Sheet of a multi-sheet set carries the How_To_Read_Panel, the same Page_Set_Id, and "sheet x of y" plus "page x of y" in the footer (Requirement 5.3).

### Text fallback (Requirement 8)

When the Page_Input is ≤ 4,096 bytes, the input is also printed as base64 (standard alphabet, RFC 4648) in lines of 32 characters, each line followed by a two-character Check_Letter. The lines print on DEDICATED typing sheets appended after the QR sheets of the same page set, labelled "sheet x of y" continuing the same count (a 4,096-byte input has 171 lines, about 4 typing sheets; a 16-byte input has 1 line, 1 typing sheet); the QR sheets themselves carry no text-fallback lines (Requirement 8.1). The Check_Letter scheme (Decision D6): compute `v = (Σ_i b_i · ((i mod 5) + 1)) mod 1024` over the line's base64 characters (b_i the character code, i the 0-based position), then emit the two characters `ALPH[v >> 5] ALPH[v & 31]` where `ALPH` is the RFC 4648 base32 alphabet `A–Z` + `2–7` — 32 unambiguous uppercase characters, avoiding the confusable digits 0 and 1. A single changed character in the line changes the weighted sum and hence (with probability 1 − 1/1024 per change, and the flip is also visible as a decode mismatch) the Check_Letter pair. The panel on the typing sheets labels the lines with typing instructions and repeats the Sheet's footer identification (Requirement 8.3). Inputs above 4,096 bytes get no typing sheets; their QR sheets print a one-line note that hand-typing is not offered at this size.

### How_To_Read_Panel (Requirement 7)

Panel content, per Sheet: what this page is ("an encrypted backup, not the secret itself"); how many pages are needed (Threshold_k of Share_Count_n for a Share, "1 page, no splitting" for an envelope); which page this is (Share_Index); how to restore (scan the codes with the Vellum app, or type the lettered lines when present); the honest limits sentence (a found page plus the passphrase can be read). For envelope inputs only, the panel adds the exact openssl command:

```
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in page.bin -pass pass:<your passphrase>
```

with the honest typing instructions (Requirement 7.2): for an unsplit backup of 4,096 bytes or less, type the lines on the typing sheets, drop the two check letters at the end of each line, run `base64 -d` (or an equivalent decoder) on the typed characters to produce page.bin, then run the openssl command with the passphrase. The panel states that this hand-typing path works only for unsplit backups of 4,096 bytes or less, and that larger backups need the Vellum app. Jargon rules: the words "QR", "chunk", and "parity" never appear unexplained — the panel says "square codes", "blocks", and "spare blocks" (Requirement 7.4). Vellum version and format names VLP1/VLS1 appear on every Sheet (Requirement 7.3).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Round-trip, any size, any order

For any valid Page_Input (either kind, 16 bytes to the maximum Share size), rendering and then rebuilding from all Chunks presented in any order returns the exact original bytes and the correct kind, and the chunk count equals the pure-function value from input length and Parity_Ratio. Two renders of the same Share produce byte-identical Chunks (deterministic parity, fixed evaluation points); two renders of the same envelope differ only in their fresh Page_Set_Id, and either Page_Set rebuilds the exact original input bytes.

**Validates: Requirements 1.1, 1.5, 2.4, 6.1**

### Property 2: Up-to-erasure-limit tolerance

For any valid Page_Input, any Parity_Ratio, and any subset of each Erasure_Group missing up to Repair_Limit Chunks, rebuilding from the surviving Chunks in any order returns the exact original bytes.

**Validates: Requirements 3.5, 6.2**

### Property 3: Excess damage fails clearly, never wrongly

For any valid Page_Input and any pattern missing more than Repair_Limit Chunks of some Erasure_Group, rebuildPage throws `TooDamagedError` with the exact plain-language message and never returns any bytes.

**Validates: Requirements 3.6**

### Property 4: Single-byte corruption always detected

For any rendered Chunk and any single byte position within it, including the Chunk_Checksum bytes themselves, flipping that byte is detected by Chunk_Checksum verification, with a 2⁻³² chance of a miss per damaged chunk (the checksum is 4 truncated SHA-256 bytes), and a Chunk that fails verification is treated as known-missing, not as an error by itself.

**Validates: Requirements 4.4, 4.5**

### Property 5: Mixed pages rejected

For any two Page_Sets rendered from distinct inputs (or the same input twice, which yields different Page_Set_Ids for envelope inputs), presenting any mix containing at least one Chunk from each causes rebuildPage to throw `MixedSetsError` with the exact message and never return bytes. Share renders of the same input are byte-identical (deterministic parity), so mixed-set detection rests on the Page_Set_Id; envelope renders of the same input differ by their fresh Page_Set_Id and are therefore always distinguishable.

**Validates: Requirements 4.3, 6.3**

### Property 6: Layout never overflows

For any valid Page_Input up to the maximum, the computed layout assigns every Chunk to exactly one Sheet, no Sheet holds more than 24 Chunks, every QR fits its grid cell at the design's module size, the QR sheet count equals ceil(total chunks / 24), and the Text_Fallback lines never exceed the typing-sheet line budget, with typing sheets continuing the "sheet x of y" count after the QR sheets.

**Validates: Requirements 5.4, 5.3**

### Property 7: Text fallback round-trip and detection

For any Page_Input of at most 4,096 bytes, the concatenated base64 lines (check letters removed) decode to the exact original bytes, and flipping any single character of any line causes that line's Check_Letter to mismatch.

**Validates: Requirements 8.2**

**Redundancy check:** Requirement 6.2 is the end-to-end assertion of Requirement 3.5 and is merged into Property 2. The chunk-count determinism of 2.4 is folded into Property 1. No two remaining properties validate the same behavior: round-trip, erasure tolerance, over-limit rejection, corruption detection, set-mixing rejection, layout bounds, and text-fallback integrity are seven distinct failure modes.

## Error Handling

Error taxonomy, one class and one message per failure type, no overlapping rows. Messages are the exact strings the requirements define; none contains hex, binary, or payload data (Requirement 10.4).

| Condition | Error class | userMessage |
|---|---|---|
| More than Repair_Limit Chunks of some Erasure_Group missing or checksum-failed, or fewer than data-count survivors (Requirements 3.6, 6.2) | `TooDamagedError` | "Too much of this page set is missing or damaged. Rescan or reprint the affected sheets." |
| Chunks from two different Page_Sets, or surviving Chunks disagree on k, n, Share_Index, data count, or parity count (Requirements 4.3, 6.3) | `MixedSetsError` | "These pages are from different backups and cannot be combined." |
| Page_Input larger than 100,115 bytes (Requirement 5.5) | `BackupTooLargeError` | "That backup is too large to print. Seal a smaller secret or split it first." |
| Ciphertext_Envelope input larger than 100,064 bytes (Requirement 5.5) | `NotASealedPageError` | "That backup is not a valid sealed page." |
| Page_Input shorter than 16 bytes (Requirement 5.1's floor) | `NotASealedPageError` | "That backup is not a valid sealed page." |
| Page_Input with neither `VLS1` nor `Salted__` magic (Requirement 1.3's sniff) | `NotASealedPageError` | "That backup is not a valid sealed page." |

A Chunk that fails checksum verification, or is too short to parse, is not an error: it is known-missing and counted against the Repair_Limit (Requirement 4.5). Duplicates are removed as no-ops (Requirement 6.4). The mixed-set message is deliberately the same sentence Split uses, so the UI shows one consistent meaning for "pages from different backups". The three `NotASealedPageError` rows share a class and message by design: an input that is too short, has a wrong magic, or is an over-size envelope is, to the user, the same failure — not a sealed page. The over-size envelope is its own row (distinct from the Share's `BackupTooLargeError`) because the Seal module cannot produce an envelope over 100,064 bytes, so a larger one is not a sealed page at all, whereas an over-size Share is real but unprintable. No other pair of rows shares a message.

## Decisions

The Divergence register in requirements.md is settled here as Decisions D1–D7; the Restore design must be updated to match when the specs are next reconciled (see Open Issues).

- **D1 — Page_Input union.** `renderPage` accepts a Share or an unsplit Ciphertext_Envelope, so an unsplit backup prints through the same path. The kind is sniffed from the leading magic, the only structural read of the input beyond the Share header fields.
- **D2 — Typed rebuild result.** `rebuildPage` returns `{ data, kind }` so Restore knows whether to call Split's combine or pass the envelope to Seal's unseal.
- **D3 — 24 chunks per Sheet, 6 × 4 grid.** 190.5 mm of printable width over 6 columns gives 31.75 mm cells, fitting a version-13 QR (69 modules, 27.6 mm + 1.6 mm quiet zone per side = 30.8 mm) with clearance, 0.40 mm modules ≈ 4.7 dots at 300 dpi. Four rows fit the ~169 mm left below the header, panel, and footer. 24 chunks per Sheet makes the largest backup 22 QR sheets (twice the earlier draft's 11, a direct consequence of the corrected level-M capacities in D4).
- **D4 — Chunk_Payload_Size = 256 bytes; QR level M.** A full chunk is 284 bytes (24-byte header + 256 + 4-byte checksum), which fits QR version 13 at level M (official capacity 331 bytes, 69 × 69 modules, 47 bytes of headroom). Correction, recorded honestly: the earlier draft of this decision quoted level-L capacities as level-M — 586 bytes at V16, 425 at V13, and the rest of that table were level-L figures — and sized the payload (512 bytes, 540-byte chunk, version 16) to numbers the level-M specification does not support. With the official level-M capacities, a 512-byte chunk needs a version too large to print at a scannable module size, so the payload drops to 256 and the full chunk to 284. Level M (≈ 15% codeword redundancy) remains the sweet spot: level L saves module rows but scans materially worse off a 300 dpi laser print, and level Q would force roughly one version larger for the same 284-byte chunk and shrink modules below 0.40 mm. Honest numbers: at version 13/M the module is 0.40 mm; 300 dpi gives 11.8 dots/mm, so 4.7 dots per module — above the 3-dot floor. 256 is a power of two, keeps slicing and length arithmetic trivial, and gives 392 data chunks in two 255-chunk groups (196 + 59 each) for the maximum input at 0.30 parity.
- **D5 — Parity_Ratio 0.30, Repair_Limit = parity count, m ≥ 2 guaranteed.** Default 30% of each group, configurable per render, clamped so every group has at least 2 parity chunks (the Restore design's floor). The actual limit is self-described per group in the Chunk headers (data count + parity count), not a global constant.
- **D6 — Check letters on Text_Fallback lines.** Two base32 characters (RFC 4648 alphabet, avoiding 0/1) from a position-weighted mod-1024 sum of the line's 32 base64 characters, per the scheme in Data Models. Line-level, not chunk-level; the Chunk relies on its binary checksum. Restore's text entry inherits this scheme.
- **D7 — Chunk_Checksum is 4 truncated SHA-256 bytes.** Per-chunk overhead stays 28 bytes; a 4-byte truncatum still catches single-byte and typical smudge damage (1 − 2⁻³² per flip). Ultimate integrity rests on Split's 32-byte Share_Checksum and Seal's Integrity_Wrapper after rebuild.
- **D8 — Expected chunk count carried per group** (data count + parity count in every Chunk header) rather than one page-level count, because groups span continuation Sheets.
- **D9 — Sheets are the continuation unit** ("sheet x of y" in addition to "page x of y"), because one Share's chunks exceed one Letter page.
- **D10 — Vendored QR library: `qrcode-generator` by Kazuhiko Arase** (npm `qrcode-generator`), the leading candidate. It is generation-only (no decoder), MIT-licensed per its repository, roughly 10 KB minified, dependency-free, and one of the most widely deployed QR generators (it predates and underlies several popular wrappers), which is the closest thing to an audit a vendored micro-library gets. The license file is copied into `vendor/` at vendoring time and the claim re-verified then (Requirement 11.1). A build-time self-test asserts the vendored copy is byte-identical and pinned by hash.
- **D11 — PDF is out of scope.** Sheets are self-contained SVG / print stylesheets; a PDF pipeline, if wanted, belongs to Restore where the browser print dialog already covers it.
- **D12 — Deterministic evaluation points x = 1..k+m.** The systematic generator `[I | P]` is row-reduced from the fixed Vandermonde matrix at evaluation points x = 1, 2, …, k+m (the first k+m of 1..255), so the parity depends only on k and m — both carried in every Chunk header. No randomness is stored anywhere in a render, and the parity is fully deterministic: two renders of the same Share produce byte-identical Chunks, and the only random value in any render is the fresh Page_Set_Id of an envelope input. Reproducibility is the reason: a reader 30 years from now needs nothing but the public VLP1 spec and the k and m in the chunk headers to rebuild the parity matrix; per-render or stored randomness would make that impossible.

## Testing Strategy

- **Property-based (fast-check, ≥ 100 iterations per property):** the seven Correctness Properties. All Page_Input values are produced by sealing or splitting Fake_Data from `data/sample-secrets.json` through the real Seal and Split modules, or are clearly-fake generated byte arrays labelled as such in the test file (Requirement 10.5). Everything is in-memory and pure, so PBT is the right fit. Each test is tagged: `**Feature: page, Property {number}: {property_text}**`.
- **Unit (example):** VLP1 encode/parse round-trip on fixed vectors; every per-field validation rule; Check_Letter computation against hand-computed values; error message exact strings; kind sniffing (VLS1 / `Salted__` / neither); OpenSSL command string for envelope panels; jargon rules (panel copy contains no unexplained "QR"/"chunk"/"parity").
- **Layout smoke (single execution at max size):** render a 100,115-byte Share and assert 22 QR sheets in two Erasure_Groups (196 + 59 each), 24-chunk sheet fill, and geometry within the printable area; render the 16-byte minimum (1 QR sheet + 1 typing sheet, 1 line) and the 4,096-byte text-fallback boundary (1 QR sheet + 4 typing sheets, 171 lines).
- **Integration (example, 2–3 cases):** seal → render → rebuild → unseal end-to-end with a fake secret; split → render one Share → rebuild → combine; no-network smoke with stubbed fetch/XHR asserting zero requests during render and rebuild.
- **QR verification:** the vendored library's output for a known chunk is compared against a fixed byte-exact SVG snapshot, and (per Open Issues) against a real 300 dpi print for scan-ability confirmation.

## Open Issues

- **Restore reconciliation.** The Restore design assumed `renderPage(share)`, a fixed m = 2, one page-level chunk count, and check letters on Chunks. Decisions D1–D9 must be written back into the Restore design when the specs are next reconciled; until then this document is authoritative for the Page side of the interface.
- **Check-letter scheme confirmation.** The mod-1024 weighted sum (D6) is chosen for hand-verifiability, but a mod-97 scheme (two decimal characters, ISO 7064 style) is an alternative worth one round of UX review before the Text_Fallback is frozen.
- **QR print-size verification on real hardware.** The 0.40 mm / 4.7-dot module estimate is computed, not measured; a one-time 300 dpi laser print and phone-scan test of a version-13 grid must confirm it before release.
- **Multi-group layouts beyond the default ratio.** The largest supported inputs now use two groups at the default ratio, so multi-group rendering is exercised by the max-size smoke test; a configurable ratio forcing three or more groups still needs its own integration case once the option is exposed in the UI.
