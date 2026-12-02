# Requirements Document

## Introduction

Page is the printing half of Vellum. It takes one Share (from the Split module) or one unsplit Ciphertext_Envelope (from the Seal module) and turns it into printable US Letter sheets that survive damage and explain themselves to a stranger decades later. Each sheet carries QR-style chunks — standard QR codes plus spare parity chunks — so a stained or torn sheet still decodes, a "how to read this page" panel in plain English, and a footer identifying the page set. Page never sees the Passphrase or the plaintext; it only handles opaque Share or Ciphertext_Envelope bytes.

Page runs fully offline in the browser. It uses the same GF(256) arithmetic as the Split module (the AES reduction polynomial 0x11B, `src/split/gf256.ts`) for its erasure coding, and WebCrypto for hashing. Where this document keeps or changes the interface the Restore design assumed (magic `VLP1`, numbered chunks with per-line check letters, `renderPage`/`rebuildPage`, repair limit, page headers carrying Set_Id, Threshold_k, Share_Count_n and expected chunk count), the differences are recorded in the Divergence register at the end and will be settled as Decisions in design.md. Task decomposition and PBT task markers are deferred to tasks.md.

## Glossary

- **Page_Module**: The TypeScript module in `src/page/` that provides page rendering and chunk rebuilding.
- **Page_Input**: The union type a render accepts: one Share (Split module output) or one Ciphertext_Envelope (Seal module output, the unsplit single-page-backup case). Divergence from the Restore design, which assumed `renderPage(share)` only.
- **Ciphertext_Envelope**: The binary output of the Seal module: `Salted__` magic (8 bytes) + 8-byte random salt + AES-256-CBC ciphertext, at most 100,064 bytes (Seal's maximum, from a 100,000-byte Secret plus its 40-byte Integrity_Wrapper). Page treats it as opaque bytes.
- **Share**: One output unit of the Split module, in VLS1 format (magic `VLS1`, Set_Id, Threshold_k, Share_Count_n, Share_Index, payload, Share_Checksum). Page treats it as opaque bytes.
- **Set_Id**: The 8-byte identifier from the Split module, present in every Share. For a Page_Input that is a Ciphertext_Envelope (no Split involved), the Page_Module generates its own 8-byte Page_Set_Id once per render.
- **Page_Set_Id**: The 8-byte identifier written into every chunk header and footer of one rendered page set: the Share's Set_Id when the input is a Share, otherwise 8 fresh bytes from `crypto.getRandomValues`.
- **Threshold_k, Share_Count_n**: As defined in the Split spec; copied into the page header and the "how to read this page" panel when the input is a Share. For an envelope input, both are shown as 1.
- **Chunk**: One printable data unit: a small binary blob (header + payload slice + checksum) encoded as one QR code. Its format is defined in Requirement 4.
- **Data_Chunk**: A Chunk carrying a slice of the Share or Ciphertext_Envelope bytes.
- **Parity_Chunk**: A Chunk carrying erasure-code parity, computed so that any up to Repair_Limit missing or damaged Chunks in its Erasure_Group can be rebuilt.
- **Erasure_Group**: A set of at most 255 Chunks (data plus parity) over which one Reed-Solomon-style erasure code runs, using GF(256) with the 0x11B polynomial from `src/split/gf256.ts`.
- **Repair_Limit**: The number of Chunks per Erasure_Group that can go missing (a QR that fails to decode is a known-missing Chunk) and still be rebuilt. Equals the parity count of the group. Divergence from the Restore design, which assumed a fixed m = 2; here the limit is the group's parity count (about 30% of the group by default), and m = 2 is only the minimum guarantee.
- **Parity_Ratio**: The fraction of Chunks in an Erasure_Group that are Parity_Chunks. Default 0.30, configurable per render.
- **Chunk_Payload_Size**: The number of Share or Ciphertext_Envelope bytes carried by one Data_Chunk. Default 256 bytes (a full 284-byte Chunk = 24-byte header + 256-byte payload + 4-byte Chunk_Checksum, fitting a version-13 level-M QR of 69 × 69 modules at ≈ 4.7 dots per module at 300 dpi), a named constant to be fixed in design.md.
- **QR_Error_Correction**: The QR error-correction level used for every Chunk QR. Default level M, a named constant to be fixed in design.md.
- **Sheet**: One printed US Letter page, the atomic unit the user handles and counts ("sheet 2 of 5").
- **Page_Set**: All Sheets produced by one render of one Page_Input, sharing one Page_Set_Id.
- **How_To_Read_Panel**: The plain-English panel printed on every Sheet, defined in Requirement 7.
- **Text_Fallback**: The optional base64 rendering of the entire Page_Input in short typed lines with check letters, defined in Requirement 8.
- **Check_Letter**: A short character code printed with each Text_Fallback line (and used conceptually by the Restore text entry) so a mistyped line is detected.
- **Fake_Data**: The obviously fake secrets in `data/sample-secrets.json`. In tests, Page_Input values are always Shares split from, or envelopes sealed with, Fake_Data.

## Requirements

### Requirement 1: Render a printable page set from a Share or an envelope

**User Story:** As a user, I want my sealed data turned into paper pages, so that I can keep a backup that does not depend on a computer.

#### Acceptance Criteria

1. WHEN a Page_Input (a Share or a Ciphertext_Envelope) is provided, THE Page_Module SHALL return a complete Page_Set of print-ready Sheets whose content, taken together, is sufficient to rebuild the exact input bytes.
2. THE Page_Module SHALL expose the operation as `renderPage(input: Page_Input, options?)` and the reverse operation as `rebuildPage(chunks)`, keeping the operation names the Restore design assumed; the `renderPage` parameter is the Page_Input union, which is the recorded divergence from `renderPage(share)`.
3. THE Page_Module SHALL treat the Page_Input as an opaque byte sequence and SHALL NOT inspect, decode, or depend on the meaning of `Salted__`, `VLS1`, or any payload content beyond reading the Share header fields needed for the panel (Set_Id, Threshold_k, Share_Count_n, Share_Index).
4. WHEN the Page_Input is a Share, THE Page_Module SHALL copy the Share's Set_Id, Threshold_k, Share_Count_n, Share_Index, and payload length into every Sheet's header block; WHEN the Page_Input is a Ciphertext_Envelope, THE Page_Module SHALL write Threshold_k = 1, Share_Count_n = 1, and a freshly generated Page_Set_Id, generated once per render from `crypto.getRandomValues`.
5. FOR ALL valid Page_Inputs, rendering the same input twice SHALL produce two Page_Sets with identical chunk bytes when the input is a Share (the Page_Set_Id is the Share's Set_Id and the parity is deterministic per Requirement 3.1), different chunk bytes only in the Page_Set_Id when the input is a Ciphertext_Envelope (fresh Page_Set_Id from `crypto.getRandomValues`), and either Page_Set SHALL rebuild the exact original input bytes. *(PBT: round-trip; envelope Page_Set_Id freshness only)*

### Requirement 2: Chunk the input into QR-sized units

**User Story:** As a user, I want my data printed as scannable blocks, so that a phone camera can read them off paper.

#### Acceptance Criteria

1. WHEN a Page_Input is rendered, THE Page_Module SHALL slice it into Data_Chunks of exactly Chunk_Payload_Size bytes (default 256, final Data_Chunk shorter), and each full 284-byte Chunk SHALL be encoded as one standard QR code at QR_Error_Correction level M, version 13 (69 × 69 modules, capacity 331 bytes at level M), so that each QR is at most 27.6 mm at 0.40 mm modules and, with the required quiet zones, fits the 31.75 mm cell of the 6 × 4 grid, scannable from a 300 dpi black-and-white laser print and a phone camera. Chunk_Payload_Size and QR_Error_Correction are named constants to be fixed in design.md.
2. THE Page_Module SHALL choose the QR version (module count) per Chunk as the smallest version that holds the Chunk at QR_Error_Correction, and SHALL NOT mix QR versions within one Page_Set except for the shorter final Data_Chunk.
3. THE Page_Module SHALL draw randomness exclusively from `crypto.getRandomValues`, and the only random value in a render SHALL be the Page_Set_Id for a Ciphertext_Envelope input; all parity is deterministic per Requirement 3.1.
4. FOR ALL Page_Inputs from 16 bytes to the largest supported input (Requirement 5), the chunk count SHALL be a pure function of input length and Parity_Ratio. *(PBT: chunk count is deterministic)*

### Requirement 3: Erasure coding so damaged sheets still decode

**User Story:** As a user, I want spare blocks printed alongside the real ones, so that a stained or torn sheet still decodes.

#### Acceptance Criteria

1. WHEN a Page_Input is rendered, THE Page_Module SHALL compute Parity_Chunks so that any up to Repair_Limit Chunks missing or damaged within an Erasure_Group can be rebuilt exactly, using systematic Reed-Solomon erasure coding over GF(256) with the 0x11B polynomial from `src/split/gf256.ts`, with DETERMINISTIC evaluation points x = 1, 2, ..., k+m (the first k+m of 1..255), so the parity matrix depends only on k and m, which every Chunk header carries, and any reader can rebuild the parity matrix without any stored randomness.
2. THE Page_Module SHALL produce Parity_Chunks at the default Parity_Ratio 0.30 of each Erasure_Group, configurable per render within the bounds the design fixes (minimum enough to guarantee Repair_Limit ≥ 2, the Restore design's assumed floor).
3. THE Page_Module SHALL cap each Erasure_Group at 255 Chunks total (data plus parity) and SHALL split larger inputs into multiple Erasure_Groups, each self-describing in its Chunk headers, spread across labelled continuation Sheets.
4. THE Page_Module SHALL number Chunks within the Page_Set so that the data Chunks, in index order, concatenate to the exact original Page_Input bytes. *(PBT: concatenation invariant)*
5. FOR ALL valid Page_Inputs, all Parity_Ratios, and all subsets of each Erasure_Group missing up to Repair_Limit Chunks, rebuilding from the surviving Chunks in any order SHALL return the exact original Page_Input bytes. *(PBT: up-to-m erasure tolerance, any order)*
6. WHEN more than Repair_Limit Chunks of some Erasure_Group are missing, THE Page_Module SHALL return the plain-language error: "Too much of this page set is missing or damaged. Rescan or reprint the affected sheets." without returning any reconstructed bytes. *(PBT: excess damage never returns wrong bytes)*

### Requirement 4: Each Chunk is self-describing and self-checking

**User Story:** As a user, I want each block to carry and verify its own identity, so that a wrong or damaged block is caught rather than silently corrupting my backup.

#### Acceptance Criteria

1. THE Page_Module SHALL format each Chunk as the following byte sequence in order: magic bytes `VLP1` (4 bytes, ASCII), Page_Set_Id (8 bytes), Threshold_k (1 byte), Share_Count_n (1 byte), Share_Index (1 byte, 0 for an envelope input), group index (1 byte), chunk index (2 bytes, big-endian, unique within the Erasure_Group), data count (2 bytes, big-endian), parity count (2 bytes, big-endian), payload length (2 bytes, big-endian), payload (payload-length bytes), Chunk_Checksum (4 bytes, the first 4 bytes of the SHA-256 of all preceding bytes of this Chunk, computed with WebCrypto).
2. THE Page_Module SHALL write the same Page_Set_Id, Threshold_k, Share_Count_n, and Share_Index into every Chunk of a Page_Set, and the same group index, data count, and parity count into every Chunk of an Erasure_Group.
3. WHEN rebuildPage is given a Chunk whose Page_Set_Id differs from the Page_Set being rebuilt, THE Page_Module SHALL reject the Chunk and return the plain-language error: "These pages are from different backups and cannot be combined." without accepting the Chunk or returning bytes. *(PBT: mixed pages rejected)*
4. FOR ALL Chunks, flipping any single byte at any position, including the Chunk_Checksum itself, SHALL be detected by Chunk_Checksum verification, with a 2^-32 chance of a miss per damaged chunk (the checksum is 4 bytes). *(PBT: single-byte corruption detected, 2^-32 miss chance per damaged chunk)*
5. WHEN a Chunk fails its Chunk_Checksum verification, THE Page_Module SHALL treat that Chunk as known-missing for the purposes of the Repair_Limit, not as an error by itself.

### Requirement 5: Sheet capacity and continuation

**User Story:** As a user, I want the whole backup printed on as few standard pages as possible, so that printing is practical and my original size limit is not cut.

#### Acceptance Criteria

1. THE Page_Module SHALL accept Ciphertext_Envelope inputs from 16 to 100,064 bytes (the Seal module's maximum) and Share inputs from 67 (16 + 51) to 100,115 bytes (51 = 19-byte VLS1 header + 32-byte Share_Checksum), and SHALL NOT shrink the Seal module's 100,000-byte Secret limit.
2. THE Page_Module SHALL lay out a fixed maximum number of Chunks per Sheet, a named constant (default 24, a 6 × 4 grid) to be fixed in design.md, together with the margins and quiet zones the QR specification requires.
3. WHEN the Chunks of a Page_Input do not fit on one Sheet, THE Page_Module SHALL spill onto labelled continuation Sheets and number every Sheet "sheet x of y" in the footer, and every Sheet SHALL carry the How_To_Read_Panel and the same Page_Set_Id, so any single Sheet is identifiable.
4. FOR ALL valid Page_Inputs up to the maximum, every produced Sheet SHALL fit its assigned Chunks, headers, panel, and footer within the printable area of a US Letter page at the design's margins, without scaling down the QR codes. *(PBT: layout never overflows for any size)*
5. WHEN a Ciphertext_Envelope input larger than 100,064 bytes is provided, THE Page_Module SHALL return the plain-language error: "That backup is not a valid sealed page." (the Seal module cannot produce such an envelope); WHEN a Share input larger than 100,115 bytes is provided, THE Page_Module SHALL return the plain-language error: "That backup is too large to print. Seal a smaller secret or split it first."

### Requirement 6: Rebuild the input from collected Chunks

**User Story:** As a user scanning my pages later, I want the app to rebuild my sealed data from the blocks it read, so that the restore can continue.

#### Acceptance Criteria

1. WHEN a set of Chunks containing every Data_Chunk of every Erasure_Group of a Page_Set is provided in any order, THE rebuildPage operation SHALL return the exact original Page_Input bytes, plus its kind (Share or Ciphertext_Envelope). *(PBT: round-trip for any size, any order)*
2. WHEN some Data_Chunks are missing but no Erasure_Group is missing more than its Repair_Limit, THE rebuildPage operation SHALL reconstruct the missing Data_Chunks from Parity_Chunks and return the exact original Page_Input bytes. *(PBT: erasure rebuild, same as 3.5, asserted end to end)*
3. WHEN Chunks from two different Page_Sets are provided, THE rebuildPage operation SHALL return the plain-language error from Requirement 4.3 and SHALL NOT return bytes. *(PBT: mixed sets rejected)*
4. THE rebuildPage operation SHALL accept Chunks from any Sheet of the Page_Set in any order, with duplicates removed as no-ops, and SHALL verify every Chunk_Checksum before any reconstruction is attempted.
5. THE Page_Module SHALL expose rebuildPage as `rebuildPage(chunks): { data, kind }`, keeping the operation name the Restore design assumed; the typed result is the recorded divergence.

### Requirement 7: The page explains itself

**User Story:** As a stranger finding this paper in 30 years, I want the page to tell me what it is and how to read it, so that I can recover it without guessing.

#### Acceptance Criteria

1. THE Page_Module SHALL print on every Sheet a How_To_Read_Panel in plain English containing: what this page is (an encrypted backup, not the secret itself), how many pages are needed to unlock (Threshold_k of Share_Count_n, or 1 for an unsplit backup), which page this is (Share_Index), and how to restore it with the Vellum app (scan the codes with a phone, or type the lines by hand when present).
2. WHEN the Page_Input is a Ciphertext_Envelope (unsplit backup), THE How_To_Read_Panel SHALL also print the exact openssl command needed to decrypt without the app: `openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in page.bin -pass pass:<your passphrase>`, together with honest typing instructions: for an unsplit backup of 4,096 bytes or less, type the text lines on the typing sheets, drop the two check letters at the end of each line, run `base64 -d` (or an equivalent decoder) on the typed characters to produce page.bin, then run the openssl command with the passphrase. The panel SHALL also state that this hand-typing path works only for unsplit backups of 4,096 bytes or less, and that larger backups need the Vellum app.
3. THE Page_Module SHALL print the Vellum version and the format names VLP1 (page format) and VLS1 (share format) on every Sheet, so future readers can find the public format spec.
4. THE How_To_Read_Panel SHALL use no unexplained jargon: the words "QR", "chunk", and "parity" SHALL NOT appear, or SHALL each be followed by a one-line plain-English explanation.
5. THE Page_Module SHALL honestly state limits: the panel SHALL say that a page protects against loss and casual reading but that a found page plus the passphrase can be read.

### Requirement 8: Text fallback for hand typing

**User Story:** As a user with no camera, I want the data printed as typeable lines, so that I can restore by hand.

#### Acceptance Criteria

1. WHEN the Page_Input is at most 4,096 bytes, THE Page_Module SHALL also print it as base64 in lines of 32 characters, each line followed by a two-character Check_Letter derived from the line's bytes (scheme fixed in design.md), on DEDICATED typing sheets appended after the QR sheets of the same page set, labelled "sheet x of y" continuing the same count (a 4,096-byte input has 171 lines, about 4 typing sheets; a 16-byte input has 1 line, 1 typing sheet); WHEN the Page_Input is larger, THE Page_Module SHALL omit the Text_Fallback and print a one-line note saying so on the QR sheets.
2. THE Text_Fallback lines, concatenated and decoded, SHALL equal the exact original Page_Input bytes, and any single changed character in any line SHALL cause its Check_Letter to mismatch. *(PBT: round-trip and single-character detection)*
3. THE Page_Module SHALL label the Text_Fallback panel with instructions to type the lines including check letters, and SHALL repeat the Sheet's footer identification on the panel.

### Requirement 9: Print-ready layout, black and white

**User Story:** As a user, I want sheets that print cleanly on any printer, so that I can make my backup anywhere.

#### Acceptance Criteria

1. THE Page_Module SHALL produce Sheets sized for US Letter, printable in black and white only, with all data carried exclusively by QR codes and base64 text; the parchment-and-ledger decoration (warm paper tones, ink-dark serif headings, engraved feel) SHALL be applied only to non-data elements and SHALL never touch the QR codes or their quiet zones.
2. THE Page_Module SHALL render each Sheet print-ready via a print stylesheet or self-contained SVG, with no external fonts, scripts, or stylesheets loaded at render or print time.
3. THE Page_Module SHALL print on every Sheet a footer carrying the Page_Set_Id (as a short human-readable form and its hex), "page x of y" (page identification), and "sheet x of y" (continuation numbering), plus the Vellum version.
4. WHEN printed in black and white on a 300 dpi laser printer, every QR code and Text_Fallback line SHALL remain scannable or readable, per the contrast and quiet-zone rules in the design.

### Requirement 10: Offline, honest errors, no leakage

**User Story:** As a user and developer, I want the Page module to run entirely offline and fail in plain language, so that no secret can leak and every failure tells me what to do.

#### Acceptance Criteria

1. WHILE the Page_Module is running, THE Page_Module SHALL make zero network requests.
2. THE Page_Module SHALL use WebCrypto for all hashing and `crypto.getRandomValues` for all randomness, and SHALL NOT use `Math.random`.
3. THE Page_Module SHALL write no Page_Input bytes, Chunk payload bytes, or derived values to logs, error messages, or URLs.
4. THE Page_Module SHALL use exactly the plain-language error messages defined in Requirements 3, 4, 5, and 6 for their respective failure conditions, one message per failure type, with no technical detail appended and no hex or binary representation of data in any message.
5. THE Page_Module test suite SHALL use only Page_Input values produced from Fake_Data (Shares split from, or envelopes sealed with, `data/sample-secrets.json` values) or values explicitly labelled as fake within the test file.

### Requirement 11: Vendored QR library

**User Story:** As a developer, I want the QR generation done by a small audited local library, so that the render path has no network dependency and a reviewable footprint.

#### Acceptance Criteria

1. THE Page_Module SHALL generate QR codes with a small, well-known, MIT-licensed QR generation library vendored into the repository (no CDN, no runtime download), selected and justified in design.md.
2. THE Page_Module SHALL NOT include QR decoding; decoding belongs to the Restore spec, and the vendored library SHALL be generation-only unless the design documents a stronger reason.

## Divergence register (assumptions vs the Restore design)

Differences kept from the Restore design's assumptions: magic `VLP1`; numbered Chunks with check letters (in the Text_Fallback); `renderPage` and `rebuildPage` as the two operations; page headers carrying Set_Id, Threshold_k, Share_Count_n, and expected chunk count (data count). Differences chosen here, to be recorded as Decisions in design.md:

1. **`renderPage` takes a Page_Input union** (Share or Ciphertext_Envelope), not a Share only, so an unsplit backup prints through the same path.
2. **`rebuildPage` returns `{ data, kind }`**, a typed result, so Restore knows whether to call Split's combine or pass the envelope straight to Seal's unseal.
3. **Repair_Limit is the Erasure_Group's parity count (default 30% of the group), not a fixed m = 2**; m = 2 becomes the guaranteed minimum, and the actual limit is self-described per group in the Chunk headers.
4. **Chunk_Checksum is 4 bytes (truncated SHA-256)**, not the Split module's 32-byte Share_Checksum, to keep per-Chunk overhead small; full-strength integrity ultimately rests on Split's Share_Checksum and Seal's Integrity_Wrapper after rebuild.
5. **Check letters are defined on Text_Fallback lines** (two characters per 32-character line) rather than on Chunks; the Chunk level relies on its binary checksum, and the Restore text entry inherits the line-level scheme.
6. **The expected chunk count is carried as data count plus parity count per Erasure_Group** in each Chunk header, rather than one page-level count, because groups span Sheets on continuation sets.
7. **Sheets, not pages, are the continuation unit** ("sheet x of y" in addition to "page x of y"), because one Share's chunks can exceed one Letter page.
