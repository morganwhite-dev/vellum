# Tech

## Stack (proposed, confirm in Phase 2)
- TypeScript + Vite, static site, no backend.
- WebCrypto for encryption. Output format is OpenSSL-compatible (`Salted__`, PBKDF2-SHA256, AES-256-CBC) so a single page can be decrypted with the `openssl` command and no app.
- Vitest for unit tests, fast-check for property-based tests.

## Rules
- No network calls with secret data. No analytics, no remote fonts or scripts at runtime.
- No secrets in logs, error messages or URLs.
- Keep dependencies few and well known; prefer the standard library and WebCrypto.
- Every module in `src/` has a matching test in `tests/`.

## Property-based tests are required for
- encode then decode returns the original (any input)
- any k of n shares rebuild; fewer than k do not
- damaged-chunk tolerance up to the stated limit
- a wrong passphrase never returns data

## Commands
Filled in once the project is scaffolded.
