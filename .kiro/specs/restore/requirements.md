# Requirements Document

## Introduction

Restore is the recovery half of Vellum. It turns printed pages back into the secret. A user scans pages with a phone camera, uploads photos or a PDF, or (for unsplit backups of 4,096 bytes or less) types the printed text in; Restore rebuilds each page from its Chunks, combines the required number of pages when the backup was split, asks for the passphrase, unseals the Ciphertext_Envelope, and shows the secret — briefly, deliberately, and only on request.

Restore runs fully offline in the browser on phone, tablet and laptop. It never sends secret material anywhere, never writes it to storage, URLs or logs, and never shows a secret until the user has both provided the correct passphrase and explicitly asked to see it. When something is missing, damaged or mismatched, Restore says so in plain language and says what is still missing — chunk counts per Erasure_Group, sheet counts, page counts — without ever emitting cryptographic or binary detail.

The Restore module orchestrates the existing Seal and Split modules and the Page module, both now specified. After the Page module's `rebuildPage` returns a rebuilt input with its kind, Restore branches: a Share goes to Split's `combine`, an unsplit Ciphertext_Envelope goes straight to Seal's `unseal`. Detailed browser API choices, the PDF parsing approach, timeout values and the damage-tolerance handling are recorded as defaults here and belong in design.md's Decisions section later.

## Glossary

- **Restore_Module**: The TypeScript module in `src/restore/` that orchestrates page collection, rebuild, combine/unseal, and the reveal lifecycle.
- **Page_Module**: The specified module in `src/page/` (see the Page requirements and design). It renders a Page_Input (a Share or a Ciphertext_Envelope) into print-ready Sheets and rebuilds it from Chunks via `renderPage(input)` / `rebuildPage(chunks)`.
- **Chunk**: One printable data unit in VLP1 format: a 24-byte header + a payload (256 bytes for full chunks) + a 4-byte truncated SHA-256 Chunk_Checksum; a full Chunk is 284 bytes, encoded as one QR code, version 13 at level M (69 × 69 modules). Header fields, in order: magic `VLP1` (4 bytes), Page_Set_Id (8), Threshold_k (1), Share_Count_n (1), Share_Index (1, zero for an envelope input), group index (1), chunk index (2, big-endian), data count (2, big-endian), parity count (2, big-endian), payload length (2, big-endian).
- **Erasure_Group**: A set of at most 255 Chunks (data plus parity) over which one Reed-Solomon erasure code runs. Chunks carry their group index, data count and parity count in their headers. A large backup (up to 22 sheets) has two groups; smaller backups have one.
- **Repair_Limit**: Per Erasure_Group: the group's parity count (about 30% of the group, always at least 2). While missing or damaged Chunks in a group do not exceed this limit, the group can still be rebuilt; beyond it, the group is unrecoverable.
- **Sheet**: One physical printed US Letter page, the unit the user scans or types, numbered "sheet x of y" within a page set. Up to 24 Chunks per Sheet; a large backup spans up to 22 sheets.
- **Page**: One share's worth of printed material: the full set of Sheets (QR sheets, plus typing sheets when present) carrying one Share or one unsplit Ciphertext_Envelope, identified by Share_Index and a common Page_Set_Id, numbered "page x of y" among the Share_Set's pages.
- **Page_Set_Id**: The 8-byte identifier in every Chunk header of one page set: the Share's Set_Id for a Share input, or 8 fresh bytes per render for an envelope input.
- **Scanner**: The live camera capture component: `getUserMedia` for the camera stream and the platform `BarcodeDetector` when available, falling back to a vendored MIT-licensed QR decoder that runs offline.
- **Upload_Input**: Photos or PDF files supplied through a file picker, parsed entirely in the browser.
- **Text_Fallback**: The typing mode for unsplit backups of 4,096 bytes or less: the Page module prints dedicated typing sheets of base64 lines, 32 characters each followed by two Check_Letters, and the user types the lines; Restore validates each line against its Check_Letter.
- **Check_Letter**: Two base32 characters (RFC 4648 alphabet, no 0 or 1) computed per line per the Page design: `v = (Σ_i b_i · ((i mod 5) + 1)) mod 1024` over the line's 32 base64 characters (b_i the character code, i the 0-based position), emitted as `ALPH[v >> 5] ALPH[v & 31]`.
- **Page_Rebuild**: The operation that turns collected Chunks into the rebuilt Page_Input, via the Page module's `rebuildPage(chunks)`, which returns `{ data, kind }` where kind is "share" or "envelope".
- **Ciphertext_Envelope**: The binary output of the Seal module: `Salted__` magic (8 bytes) + 8-byte random salt + AES-256-CBC ciphertext, 16 to 100,064 bytes. Defined fully in the Seal requirements.
- **Share, Share_Index, Threshold_k, Share_Count_n, Share_Set**: As defined in the Split requirements. Restore consumes rebuilt Shares and hands them to the Split module's Combine operation.
- **WrongPassphraseError**: The Seal module's single plain-language failure: "That passphrase doesn't unlock this page, or the page is damaged. Check for typos or try another page."
- **MixedSetsError**: The Split module's error for pages from different backups: "These pages are from different backups and cannot be combined." The Page module uses the same sentence for Chunks whose Page_Set_Id differs.
- **NotEnoughPagesError**: The Split module's error when fewer than Threshold_k pages are provided: "Not enough pages. You need [k] pages to unlock this backup; only [count] were provided."
- **DamagedPageError**: The Split module's error when pages fail their checks and too few remain: "One of the pages is damaged or unreadable. Check that it was scanned cleanly."
- **TooDamagedError**: The Page module's error when an Erasure_Group exceeds its Repair_Limit: "Too much of this page set is missing or damaged. Rescan or reprint the affected sheets."
- **NotASealedPageError**: "That backup is not a valid sealed page." (Page module; also for inputs below the 16-byte envelope floor.)
- **BackupTooLargeError**: "That backup is too large to print. Seal a smaller secret or split it first." (Page module, over-size Share.)
- **Secret_Reveal**: The interactive display of the unsealed Secret: tap to reveal, auto-hide after 15 seconds (default, to be confirmed in design.md), a copy button that clears the clipboard after 30 seconds (default, to be confirmed in design.md), and a "wipe now" button that clears the Secret from the screen immediately.
- **Progress_Object**: A read-only, plain-data snapshot of collection state: Chunks received, Chunks missing (per Erasure_Group), each group's Repair_Limit, sheets found per page, pages found versus Share_Count_n, damaged-Chunk count, and the current state name. Exposed for a later damage-simulator demo.
- **Restore_State_Machine**: The states Idle, Collecting, Rebuilding, NeedsPassphrase, Unlocked, Error, and their permitted transitions, defined in Requirement 7.
- **Fake_Data**: The obviously fake secrets in `data/sample-secrets.json`, the only Secret values allowed in tests.

## Requirements

### Requirement 1: Accept sheets from camera, upload, or typed text

**User Story:** As a user, I want to recover my backup with whatever I have — a phone camera, a photo, a PDF, or the printed text — so that I am never blocked by the medium.

#### Acceptance Criteria

1. WHILE the camera is active, THE Scanner SHALL capture Chunks via `getUserMedia` using the platform `BarcodeDetector` when available, and a vendored MIT-licensed offline QR decoder otherwise, making zero network requests in both paths. *(Integration test: both decoder paths)*
2. WHEN the user supplies photos or a PDF through the file picker, THE Upload_Input path SHALL parse them entirely in the browser and extract Chunks without any network request. (Default approach — PDF parsing via a vendored library such as pdf.js rendered to images, then the same QR decode path — to be recorded as a design decision.)
3. WHEN the user chooses the Text_Fallback, THE Restore_Module SHALL accept typed lines of 32 base64 characters each followed by its two Check_Letters, shall compute the Check_Letter pair per the Page design's scheme (`v = (Σ_i b_i · ((i mod 5) + 1)) mod 1024` over the line's base64 characters, emitted as `ALPH[v >> 5] ALPH[v & 31]`, RFC 4648 base32 alphabet without 0 and 1), and SHALL reject any line whose Check_Letter pair does not match with the plain-language message: "That line doesn't match its check letter. Check for typos and retype the line." THE Text_Fallback SHALL be offered only for unsplit backups of 4,096 bytes or less, and THE Restore_Module UI SHALL say so with one plain-language line wherever typing is offered. *(PBT: one wrong character is caught)*
4. THE Scanner, Upload_Input, and Text_Fallback SHALL all feed the same Chunk collection, so Chunks from different sources combine identically.

### Requirement 2: Accept chunks in any order, from any sheet, with duplicates

**User Story:** As a user, I want to scan sheets in whatever order I find them and re-scan a smudged corner without penalty, so that collection is forgiving.

#### Acceptance Criteria

1. THE Restore_Module SHALL accept Chunks in any order, from any Sheet of any Page of the Share_Set, and SHALL treat a duplicate Chunk (same Page_Set_Id, group, chunk index, content) as a no-op.
2. WHEN a duplicate Chunk carries different content for the same key, THE Restore_Module SHALL prefer the copy that passes its Chunk_Checksum and SHALL count the other as damaged.
3. FOR ALL orderings and any duplication of Chunks, THE Restore_Module SHALL produce the same collection result. *(PBT: any order with duplicates gives the same result)*
4. THE Restore_Module SHALL update the Progress_Object after every received Chunk, and the counts of Chunks received and Pages found SHALL never decrease. *(PBT: progress counts never go backwards)*

### Requirement 3: Show live progress and what is still missing

**User Story:** As a user, I want to see how far along the scan is and what is missing, so that I know whether to keep scanning, rescan a sheet, or find another copy.

#### Acceptance Criteria

1. WHILE Chunks are being collected, THE Restore_Module SHALL display, per Page and per Erasure_Group, both the sheet and page counts, in the style: "Page 2, group 1: 14 of 20 chunks, repair possible" — the Chunks received, the Chunks expected (data count plus parity count), and whether missing or damaged Chunks are within that group's Repair_Limit.
2. WHILE Pages are being found, THE Restore_Module SHALL display "pages found: 2 of 3" style totals against Share_Count_n, together with the sheets of each found page, in the style: "page 1: sheets 1–22 of 22", so the physical sheet count and the share's page position are both visible.
3. WHEN Chunks, Sheets or Pages are still missing, THE Restore_Module SHALL name what is missing (which Page, which Erasure_Group, how many Chunks, which sheets) in plain language, with no binary, hex or cryptographic detail.
4. WHEN a Chunk is damaged (failed Chunk_Checksum) but the group's Repair_Limit is not yet exceeded, THE Restore_Module SHALL count it as damaged and continue collection rather than failing.

### Requirement 4: Rebuild automatically, tolerating damage within per-group limits

**User Story:** As a user, I want the rebuild to start as soon as it can and to survive stained or torn sheets, so that normal wear does not cost me my backup.

#### Acceptance Criteria

1. WHEN every Erasure_Group of a Page has all its Chunks, or is missing no more than its Repair_Limit, THE Restore_Module SHALL call `rebuildPage` with that Page's collected Chunks and produce that Page's rebuilt input automatically, without user action.
2. WHEN a damaged Chunk is skipped, THE Restore_Module SHALL skip it and continue, and missing Chunks SHALL be fatal only when some Erasure_Group exceeds its Repair_Limit, in which case THE Page module's TooDamagedError applies.
3. FOR ALL valid backups, dropping up to each Erasure_Group's Repair_Limit of Chunks in every group and dropping up to Share_Count_n minus Threshold_k Pages, THE Restore_Module SHALL still rebuild and combine to the original Ciphertext_Envelope. *(PBT: end-to-end seal → split → page → per-group damage → restore → unseal returns the exact Fake_Data secret)*
4. WHEN damage exceeds a group's Repair_Limit, THE Restore_Module SHALL fail with the Page module's TooDamagedError message ("Too much of this page set is missing or damaged. Rescan or reprint the affected sheets.") and SHALL return no Share, Ciphertext_Envelope or Secret bytes. *(PBT: too much missing fails clearly and never returns wrong data)*

### Requirement 5: Reject chunks and pages from different backups

**User Story:** As a user scanning several similar-looking backups, I want a mixed pile caught, so that I never combine pages from different secrets by accident.

#### Acceptance Criteria

1. WHEN a Chunk whose Page_Set_Id differs from the Page_Set being collected is received, THE Restore_Module SHALL reject it with the mixed-backups message "These pages are from different backups and cannot be combined." (the same sentence as the Page module's chunk-level rejection and Split's MixedSetsError) and SHALL not add rejected Chunks to any collection.
2. WHEN the Combine operation is given rebuilt Shares from two different Share_Sets, THE Restore_Module SHALL surface Split's MixedSetsError with the same message "These pages are from different backups and cannot be combined."
3. WHEN a foreign Chunk is the only input scanned so far, THE Restore_Module SHALL keep the rejection message visible while collection continues, without discarding already-accepted Chunks from the current backup.

### Requirement 6: Branch on the rebuilt kind, then ask for the passphrase once

**User Story:** As a user, I want a single clear passphrase step, so that unlocking is simple and a wrong passphrase tells me so without leaking anything.

#### Acceptance Criteria

1. WHEN a Page has been rebuilt, THE Restore_Module SHALL read the kind returned by `rebuildPage`: WHEN the kind is "share", THE Restore_Module SHALL collect rebuilt Shares until Threshold_k are met and then call Split's `combine`; WHEN the kind is "envelope", THE Restore_Module SHALL pass the rebuilt Ciphertext_Envelope straight to Seal's `unseal` without any combine step. The Restore_State_Machine SHALL expose this branch as distinct transitions so the design phase can draw it.
2. WHEN enough Pages have been rebuilt to meet Threshold_k (or a single envelope Page when the backup was not split), THE Restore_Module SHALL enter NeedsPassphrase and present one passphrase input with a show/hide toggle, labelled for screen readers.
3. WHEN the user submits the Passphrase, THE Restore_Module SHALL call the Seal module's unseal and, on failure, SHALL display the WrongPassphraseError message unchanged: "That passphrase doesn't unlock this page, or the page is damaged. Check for typos or try another page." with no additional hints, timing details, or partial output. *(PBT: wrong passphrase never returns data)*
4. WHILE in NeedsPassphrase, THE Restore_Module SHALL accept re-entry of the Passphrase any number of times without restarting collection.
5. WHEN combine is short of pages, THE Restore_Module SHALL surface Split's NotEnoughPagesError ("Not enough pages. You need [k] pages to unlock this backup; only [count] were provided.") and DamagedPageError ("One of the pages is damaged or unreadable. Check that it was scanned cleanly.") verbatim.

### Requirement 7: Show the secret only after unlock, and only deliberately

**User Story:** As a user, I want the secret displayed on my terms — hidden until I tap, hidden again soon, gone when I say so — so that a glance over my shoulder or a forgotten clipboard reveals nothing.

#### Acceptance Criteria

1. WHEN the Passphrase is correct, THE Restore_Module SHALL enter Unlocked with the Secret concealed, and SHALL reveal the Secret only while the user holds or taps the reveal control.
2. WHILE the Secret is revealed, THE Restore_Module SHALL auto-hide the Secret after 15 seconds (default, to be confirmed in design.md) and SHALL provide a copy button that clears the clipboard 30 seconds after copying (default, to be confirmed in design.md).
3. THE Restore_Module SHALL provide a "wipe now" control that clears the Secret and all derived material from the screen and memory immediately.
4. THE Restore_Module SHALL never write the Secret, Passphrase, Ciphertext_Envelope, or Share bytes to localStorage, sessionStorage, IndexedDB, URLs, or logs, and SHALL keep the Secret in memory only until wipe, auto-hide timeout, or page unload.
5. WHEN the user reloads or closes the tab, THE Restore_Module SHALL discard all in-memory Secret and Passphrase material without persisting it.

### Requirement 8: State machine with impossible illegal transitions

**User Story:** As a developer, I want an explicit state machine, so that the UI can never show a secret before unlock or combine pages before validation.

#### Acceptance Criteria

1. THE Restore_Module SHALL implement the states Idle, Collecting, Rebuilding, NeedsPassphrase, Unlocked, and Error with exactly the permitted transitions: Idle → Collecting, Collecting → Rebuilding, Rebuilding → Collecting, Rebuilding → NeedsPassphrase, NeedsPassphrase → Unlocked, NeedsPassphrase → Error, and any state → Error.
2. THE Restore_Module SHALL make every transition not listed in the table impossible: an attempted illegal transition SHALL throw or be ignored, and SHALL never reach Unlocked except from NeedsPassphrase with a verified Passphrase. *(PBT: no sequence of events reaches Unlocked without a correct Passphrase)*
3. WHEN an Error state is entered, THE Restore_Module SHALL display the single plain-language message for that failure type and SHALL offer a return to Collecting that preserves already-collected valid Chunks.

### Requirement 9: Expose a read-only progress object

**User Story:** As a developer building the damage-simulator demo, I want a machine-readable progress snapshot, so that the demo can show what different damage levels do without touching internals.

#### Acceptance Criteria

1. WHILE in any state, THE Restore_Module SHALL expose a read-only Progress_Object containing: Chunks received; per Erasure_Group, Chunks missing and that group's Repair_Limit; per Page, sheets found; Pages found versus Share_Count_n; damaged-Chunk count; and the current state name.
2. THE Progress_Object SHALL contain no Secret, Passphrase, Share payload, or Ciphertext_Envelope bytes, and SHALL be a plain data snapshot suitable for the later damage-simulator demo.
3. FOR ALL sequences of Chunk events, every field of the Progress_Object SHALL change monotonically in the direction of progress or not at all (received and found counts never decrease). *(PBT: progress counts never go backwards)*

### Requirement 10: Accessibility and plain-language errors

**User Story:** As a user on a phone, in poor light, perhaps in a hurry, I want large targets, clear contrast and one clear sentence per failure, so that recovery works the first time.

#### Acceptance Criteria

1. THE Restore_Module UI SHALL provide touch targets of at least 44 × 44 CSS pixels, full keyboard operability, screen-reader labels on every control, and strong contrast per the style steering (warm paper tones, ink-dark text, serif headings, readable in black and white).
2. WHEN any failure occurs, THE Restore_Module SHALL display exactly one plain-language message per failure type, drawn from the Page, Split and Seal module messages and Restore's own three failures (camera unavailable, file unreadable, line mismatch), with no jargon (no "QR", "chunk" without a one-line explanation, "PBKDF2", "Lagrange", "Set_Id") and no technical detail appended.
3. THE Restore_Module SHALL label the Text_Fallback, camera, and upload controls so that a screen-reader user can choose an input path without sighted help.

### Requirement 11: Offline, no telemetry, fake data only in tests

**User Story:** As a developer and as a user, I want Restore to run entirely offline and to be tested only with fake data, so that no real secret can ever leave the browser or enter the repository.

#### Acceptance Criteria

1. WHILE the Restore_Module is running, THE Restore_Module SHALL make zero network requests, including no analytics, remote fonts, or script loads at runtime.
2. THE Restore_Module test suite SHALL use only Fake_Data secrets from `data/sample-secrets.json`, sealed, split, and rendered through the real Seal, Split, and Page modules before Restore.
3. IF a committed file contains a string that matches a known real-key pattern, THEN THE commit-time hook SHALL block the commit and display the matching pattern.

### Requirement 12: Property-based test coverage

**User Story:** As a developer, I want the required correctness properties written down as testable requirements, so that fast-check coverage cannot be quietly skipped.

#### Acceptance Criteria

1. THE Restore_Module test suite SHALL include a property that any ordering of Chunks, with arbitrary duplication, produces the same final collection result.
2. THE Restore_Module test suite SHALL include an end-to-end property: seal a Fake_Data secret, split it, render Pages, drop up to each Erasure_Group's Repair_Limit of Chunks per group and up to Share_Count_n minus Threshold_k Pages, restore, and unseal — returning the exact original secret.
3. THE Restore_Module test suite SHALL include a property that exceeding a group's Repair_Limit fails with the TooDamagedError message and never returns wrong or partial Secret data.
4. THE Restore_Module test suite SHALL include a property that a wrong Passphrase never produces any Secret output, and that mixed backups are rejected with the mixed-backups message at both the chunk level and the combine level.
5. THE Restore_Module test suite SHALL include a property that the Text_Fallback with one wrong character in any line is caught by the Check_Letter pair and rejected.
6. THE Restore_Module test suite SHALL include a property that Progress_Object counts never decrease across arbitrary Chunk event sequences.
