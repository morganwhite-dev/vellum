# Requirements Document

## Introduction

Seal is the passphrase encryption core of Vellum. It encrypts a user's secrets (recovery codes, passwords, wallet backups) with a passphrase before anything is printed, and decrypts them again. The output is OpenSSL-compatible so a single printed page can be decrypted years later with the standard `openssl` command and no Vellum app. Everything runs offline in the browser using WebCrypto, and a wrong passphrase or corrupted data is detected and never returns garbage.

## Glossary

- **Seal_Module**: The TypeScript module in `src/seal/` that provides encryption and decryption.
- **Secret**: A string of user data to be protected, such as a recovery code or password.
- **Passphrase**: A user-chosen string used to derive the encryption key.
- **Ciphertext_Envelope**: The binary output of encryption, in OpenSSL format: `Salted__` magic (8 bytes) + 8-byte random salt + AES-256-CBC ciphertext.
- **OpenSSL_Format**: The wire format target: `Salted__` header, PBKDF2-SHA256 key derivation, AES-256-CBC encryption, matching `openssl enc -aes-256-cbc -pbkdf2`, but with 600,000 PBKDF2 iterations instead of OpenSSL's 10,000 default, so the `-iter 600000` option is required when decrypting with the `openssl` command.
- **Integrity_Wrapper**: A binary 40-byte header (magic VLM1, 4-byte big-endian length, 32-byte SHA-256 checksum) prepended to the plaintext before encryption, so a wrong passphrase or corruption is detected on decryption.
- **WebCrypto**: The browser's built-in cryptography API (`crypto.subtle`).
- **Fake_Data**: The obviously fake secrets in `data/sample-secrets.json`, the only Secret values allowed in tests.

## Requirements

### Requirement 1: Encrypt a secret with a passphrase

**User Story:** As a user, I want my secret encrypted with my passphrase before it is printed, so that the printed page alone reveals nothing.

#### Acceptance Criteria

1. WHEN a Secret and a Passphrase are provided, THE Seal_Module SHALL produce a Ciphertext_Envelope in OpenSSL_Format containing the Secret encrypted under the Passphrase. *(PBT: round-trip)*
2. WHEN the same Secret and Passphrase are encrypted twice, THE Seal_Module SHALL produce two distinct Ciphertext_Envelopes because each uses a fresh random salt. *(PBT)*
3. THE Seal_Module SHALL prepend an Integrity_Wrapper to the Secret inside the plaintext before encryption, so that decryption can detect corruption or a wrong Passphrase.

### Requirement 2: Decrypt back to the original secret

**User Story:** As a user, I want to decrypt my sealed secret later, so that I can recover what I stored.

#### Acceptance Criteria

1. FOR ALL Secrets and Passphrases within supported size limits, THE Seal_Module SHALL return the original Secret when the Ciphertext_Envelope is decrypted with the correct Passphrase. *(PBT: round-trip, any input)*
2. WHEN a Ciphertext_Envelope is decrypted, THE Seal_Module SHALL verify the Integrity_Wrapper checksum and return the Secret only if the checksum matches.
3. THE Seal_Module SHALL support Secrets from 1 to 100,000 bytes in length, including non-ASCII characters and bytes 0x00–0xFF. *(PBT)*

### Requirement 3: Wrong passphrase or corrupted data never returns data

**User Story:** As a user, I want a wrong passphrase or damaged page detected, so that I never rely on garbage output.

#### Acceptance Criteria

1. FOR ALL Secrets and Passphrases, decrypting the Ciphertext_Envelope with any Passphrase that differs from the correct one SHALL return an error and never return the Secret or any part of the plaintext. *(PBT: wrong passphrase never returns data)*
2. WHEN any single byte in the Ciphertext_Envelope is modified, THE Seal_Module SHALL return an error rather than returning the Secret or any plaintext. *(PBT: corruption always errors)*
3. WHEN decryption fails, THE Seal_Module SHALL return the single plain-language message defined in Requirement 6, which does not include the Passphrase value or any Secret material.

### Requirement 4: OpenSSL-compatible output format

**User Story:** As a future user, I want to decrypt a page with the standard `openssl` command, so that Vellum the app is not required to recover my secret.

#### Acceptance Criteria

1. THE Seal_Module SHALL produce Ciphertext_Envelopes that decrypt with `openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in envelope.bin -pass pass:<Passphrase>` on a current OpenSSL release. The output of that command is the Integrity_Wrapper followed by the Secret, and the printed page SHALL explain how to read it. *(Integration test)*
2. THE Seal_Module SHALL derive the encryption key with PBKDF2-SHA256, an 8-byte random salt (the OpenSSL salt size), 600,000 iterations, and AES-256-CBC, using a 48-byte derived output (32-byte key followed by 16-byte IV) as `openssl enc -pbkdf2` does.

### Requirement 5: Fully offline, no secret leakage

**User Story:** As a user, I want encryption to run fully offline, so that my secret never leaves my browser.

#### Acceptance Criteria

1. WHILE the Seal_Module is running, THE Seal_Module SHALL make zero network requests.
2. THE Seal_Module SHALL use WebCrypto for all cryptographic operations including key derivation, encryption, and hashing.
3. THE Seal_Module SHALL write no Secret, Passphrase, derived key material, or decrypted output to logs, error messages, or URLs.

### Requirement 6: Plain-language error messages

**User Story:** As a non-technical user, I want a failed unlock explained in plain language, so that I know what to do next.

#### Acceptance Criteria

1. WHEN decryption fails for any reason (wrong Passphrase or damaged data, which cannot be told apart), THE Seal_Module SHALL return one plain-language message: "That passphrase doesn't unlock this page, or the page is damaged. Check for typos or try another page." It uses the word "passphrase", avoids jargon such as "block size", "padding" or "PBKDF2", and reveals no Secret or Passphrase material.

### Requirement 7: Fake data only in tests

**User Story:** As a developer, I want tests to use only fake secrets, so that no real secret ever enters the repository.

#### Acceptance Criteria

1. THE Seal_Module test suite SHALL use only Secret values from `data/sample-secrets.json` or values explicitly labelled as fake within the test file.
2. IF a committed file contains a string that matches a known real-key pattern, THEN THE commit-time hook SHALL block the commit and display the matching pattern.
