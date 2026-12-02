# Requirements Document

## Introduction

Split is the secret-sharing module of Vellum. It takes a Ciphertext_Envelope produced by the Seal module and splits it into n shares so that any k of them rebuild the original envelope exactly, while fewer than k shares reveal nothing about the contents. This lets a user print several pages and keep them in separate places — a fire, theft, or loss of some pages does not destroy the backup so long as enough pages survive.

Split operates fully offline in the browser. It never sees the passphrase or the plaintext; it only handles the opaque bytes of a Ciphertext_Envelope. Random values come exclusively from `crypto.getRandomValues`. The share format is self-describing and self-checking, so a damaged or mismatched share is detected before any reconstruction is attempted.

The design, module layout, GF(256) arithmetic tables, share byte-layout diagram, error taxonomy, and an explanation of why per-share checksums are necessary (Shamir alone cannot distinguish a corrupted share from a valid one) are deferred to design.md. Task decomposition and PBT task markers are deferred to tasks.md.

## Glossary

- **Split_Module**: The TypeScript module in `src/split/` that provides share creation and reconstruction.
- **Ciphertext_Envelope**: The binary output of the Seal module: `Salted__` magic (8 bytes) + 8-byte random salt + AES-256-CBC ciphertext. Defined fully in the Seal requirements. Split treats it as an opaque byte sequence.
- **Share**: One output unit produced by a split operation. A Share is a binary blob that includes a magic header, set metadata, a payload of Shamir share bytes, and a checksum. Its format is defined in Requirement 4.
- **Share_Set**: The complete collection of n Shares produced from one split operation. All Shares in a Share_Set carry the same Set_Id.
- **Set_Id**: An 8-byte random identifier assigned once per split, written into every Share of that Share_Set so mismatched Shares can be detected.
- **Share_Index**: The x-coordinate used in the Shamir polynomial evaluation for a given Share. An integer from 1 to 255 inclusive; 0 is never used.
- **Threshold_k**: The minimum number of Shares required to reconstruct the Ciphertext_Envelope. Written into every Share header.
- **Share_Count_n**: The total number of Shares produced by a split. Written into every Share header.
- **GF256**: The Galois field GF(2^8) with the AES reduction polynomial 0x11B, used for all Shamir arithmetic.
- **Shamir_SSS**: Shamir's secret-sharing scheme, applied byte by byte over GF256. Each byte of the Ciphertext_Envelope is treated as an independent secret.
- **Share_Payload**: The per-share byte sequence produced by evaluating each Shamir polynomial at the Share_Index, one output byte per input byte.
- **Share_Checksum**: A SHA-256 digest over all bytes of a Share that precede it (magic through Share_Payload). Used to detect damage or truncation.
- **Combine**: The reconstruction operation: given a set of Shares, validate them, then apply Lagrange interpolation over GF256 to recover the Ciphertext_Envelope.
- **Fake_Data**: The obviously fake secrets in `data/sample-secrets.json`. In tests, Shares are always derived from Ciphertext_Envelopes produced by sealing Fake_Data values.

## Requirements

### Requirement 1: Split a Ciphertext_Envelope into n Shares using Shamir secret sharing

**User Story:** As a user, I want my sealed backup split across several pages, so that I can keep copies in different places and lose some without losing access.

#### Acceptance Criteria

1. WHEN a Ciphertext_Envelope, a Threshold_k, and a Share_Count_n are provided, THE Split_Module SHALL produce exactly Share_Count_n Shares whose Share_Payloads are computed using Shamir_SSS over GF256, treating each byte of the Ciphertext_Envelope as an independent secret.
2. THE Split_Module SHALL evaluate each Shamir polynomial using coefficients drawn uniformly at random from 0 to 255 (zero allowed), obtained exclusively from `crypto.getRandomValues`, generating fresh coefficients on every split call. Excluding zero would leak information and break the "fewer than k reveal nothing" guarantee.
3. THE Split_Module SHALL assign Share_Index values 1 through Share_Count_n, one distinct value per Share, so no two Shares in a Share_Set share an index.
4. FOR ALL valid Ciphertext_Envelopes, Threshold_k values, and Share_Count_n values, performing two separate split operations on the same envelope SHALL produce two Share_Sets with different Share_Payloads and different Set_Ids, but Combining any k-subset of either set SHALL return the original Ciphertext_Envelope. *(PBT: fresh randomness, same rebuilt envelope)*

### Requirement 2: Enforce valid threshold and share-count parameters

**User Story:** As a user, I want the app to catch impossible configurations before it prints anything, so that I never end up with pages that cannot reconstruct my backup.

#### Acceptance Criteria

1. WHEN Threshold_k is less than 2 or greater than 255, THE Split_Module SHALL return the plain-language error: "The number of pages needed to unlock (k) must be between 2 and 255."
2. WHEN Share_Count_n is less than Threshold_k or greater than 255, THE Split_Module SHALL return the plain-language error: "The total number of pages (n) must be at least as large as the unlock threshold (k) and no greater than 255."

### Requirement 3: Accept Ciphertext_Envelope inputs within supported size limits

**User Story:** As a user, I want to split any envelope the Seal module can produce, so that there is no extra limit I have to work around.

#### Acceptance Criteria

1. THE Split_Module SHALL accept Ciphertext_Envelopes from 16 bytes (the accepted lower bound; the smallest real envelope the Seal module produces is 64 bytes: 16 bytes of `Salted__` magic and salt plus a 48-byte AES-256-CBC ciphertext block) up to the largest envelope the Seal module can produce (100,064 bytes). The maximum follows from a 100,000-byte Secret plus its 40-byte Integrity_Wrapper giving 100,040 bytes of plaintext, which PKCS#7-pads to at most 100,048 bytes of AES-256-CBC ciphertext, plus the 16 bytes of `Salted__` magic and salt overhead.
2. WHEN a Ciphertext_Envelope of fewer than 16 bytes or greater than 100,064 bytes (the largest envelope the Seal module can produce) is provided, THE Split_Module SHALL return a plain-language error: "That backup is not a valid sealed page."
3. THE Split_Module SHALL treat the Ciphertext_Envelope as an opaque byte sequence and SHALL NOT inspect, decode, or modify its contents.

### Requirement 4: Each Share is self-describing and self-checking

**User Story:** As a user, I want each page to carry enough information to verify itself, so that a damaged or wrong page is caught immediately rather than producing a corrupt result silently.

#### Acceptance Criteria

1. THE Split_Module SHALL format each Share as the following byte sequence in order: magic bytes `VLS1` (4 bytes, ASCII), Set_Id (8 bytes), Threshold_k (1 byte), Share_Count_n (1 byte), Share_Index (1 byte, 1–255), payload length (4 bytes, big-endian unsigned integer equal to the byte length of the Ciphertext_Envelope), Share_Payload (payload-length bytes), Share_Checksum (32 bytes, SHA-256 of all preceding bytes in this Share).
2. THE Split_Module SHALL write the same Set_Id into every Share of a Share_Set, where Set_Id is 8 bytes drawn from `crypto.getRandomValues` once per split call.
3. THE Split_Module SHALL write Share_Index as an integer from 1 to 255 and SHALL never write 0 as a Share_Index.
4. FOR ALL Shares, flipping any single byte at any position in the page, including the checksum itself, SHALL cause Share_Checksum verification to fail. *(PBT: single-byte corruption always detected)*

### Requirement 5: Combine any k or more valid Shares to rebuild the Ciphertext_Envelope

**User Story:** As a user, I want to scan or upload k or more of my pages and get back the sealed envelope, so that I can then unlock it with my passphrase.

#### Acceptance Criteria

1. FOR ALL valid Ciphertext_Envelopes, Threshold_k values, Share_Count_n values, and subsets of size exactly Threshold_k drawn from the corresponding Share_Set, THE Split_Module SHALL return the exact original Ciphertext_Envelope bytes. *(PBT: round-trip, any k-subset)*
2. FOR ALL valid subsets of size greater than Threshold_k and up to Share_Count_n drawn from the same Share_Set, THE Split_Module SHALL return the exact original Ciphertext_Envelope bytes in any order of presentation. *(PBT: larger subsets also succeed, any order)*
3. WHEN fewer than Threshold_k Shares are provided, THE Split_Module SHALL return the plain-language error: "Not enough pages. You need [k] pages to unlock this backup; only [count] were provided." without returning any Share or envelope bytes. *(PBT: fewer than k shares never returns data)*
4. WHEN the Combine operation is given Shares from two different Share_Sets (differing Set_Ids), THE Split_Module SHALL return the plain-language error: "These pages are from different backups and cannot be combined." without returning any Share or envelope bytes. *(PBT: mixed sets rejected)*
5. WHEN the Combine operation is given two or more Shares with the same Share_Index, THE Split_Module SHALL return the plain-language error: "The same page was provided more than once. Each page must be different."
6. WHEN one or more provided Shares fail their Share_Checksum verification, THE Split_Module SHALL skip those Shares and report which pages were skipped by the position the user provided them (e.g. "page 2"). IF the remaining valid Shares number fewer than Threshold_k, THEN THE Split_Module SHALL return the plain-language error: "One of the pages is damaged or unreadable. Check that it was scanned cleanly." without returning any Share or envelope bytes.
7. THE Split_Module SHALL validate every Share's checksum before attempting any Shamir reconstruction.
8. WHEN performing a Combine operation, THE Split_Module SHALL apply checks in the following order: (1) verify each Share's checksum and skip damaged pages, (2) confirm all remaining Shares share the same Set_Id, (3) confirm no duplicate Share_Index values are present, (4) confirm header consistency (k, n, payload length agreement, index ≤ n, k ≤ n), (5) confirm enough valid pages remain to meet Threshold_k.
9. WHEN any two provided Shares disagree on Threshold_k, Share_Count_n, or payload length, or WHEN any Share carries a Share_Index greater than Share_Count_n or a Threshold_k greater than Share_Count_n, THE Split_Module SHALL return the plain-language error: "These pages are from different backups and cannot be combined." without returning any Share or envelope bytes.

### Requirement 6: Plain-language errors, no jargon, no secret leakage

**User Story:** As a non-technical user, I want clear instructions when something goes wrong, so that I know exactly what to do next without needing to understand cryptography.

#### Acceptance Criteria

1. THE Split_Module SHALL use only the error messages defined in Requirements 2, 3, and 5 for their respective failure conditions, with no additional technical detail appended.
2. THE Split_Module error messages SHALL NOT include the words "GF", "polynomial", "Galois", "Lagrange", "coefficient", "Shamir", "byte", or any hex or binary representation of Share or envelope data.
3. THE Split_Module SHALL NOT include Share payload bytes, envelope bytes, or any derived value in any error message, log entry, or thrown exception message.

### Requirement 7: Fully offline, no secret leakage, fake data only in tests

**User Story:** As a developer and as a user, I want the Split module to run entirely offline and to be tested only with fake data, so that no real secret can ever enter the repository or leave the browser.

#### Acceptance Criteria

1. WHILE the Split_Module is running, THE Split_Module SHALL make zero network requests.
2. THE Split_Module SHALL use `crypto.getRandomValues` for all random values and SHALL NOT use `Math.random` or any other randomness source.
3. THE Split_Module SHALL write no Ciphertext_Envelope bytes, Share payload bytes, or derived values to logs, error messages, or URLs.
4. THE Split_Module test suite SHALL use only Ciphertext_Envelope values produced by running Fake_Data values from `data/sample-secrets.json` through the Seal module, or values explicitly labelled as fake within the test file.
