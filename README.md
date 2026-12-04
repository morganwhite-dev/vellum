# Vellum

Back up your digital life on paper. Encrypted, split across pages, readable in 30 years.

Vellum turns recovery codes, passwords and wallet backups into an encrypted paper page. It can split one backup across several pages so no single page reveals anything, and each page prints its own plain-English instructions for reading it. Everything runs offline in your browser.

Kiroween 2026 entry, category: **Resurrection** (obsolete tech: paper backups).

## What works
- **Seal:** passphrase encryption in an OpenSSL-compatible envelope (PBKDF2-SHA256, 600,000 iterations, AES-256-CBC). A wrong passphrase and a damaged page give the same plain-English message.
- **Split:** optional Shamir sharing over GF(256), so any k of n pages unlock the backup and fewer reveal nothing. Damaged pages are detected and skipped.
- **Page:** the backup becomes numbered QR chunks laid out on printable US Letter sheets with a "how to read this page" panel (plus an `openssl` command for unsplit backups).
- **Restore:** scan with a camera, upload photos or scans, or paste text. Pieces can arrive in any order, duplicates are fine, and progress shows per page. The secret stays hidden until you tap reveal and is wiped after 60 seconds.
- Runs entirely in the browser. Nothing is uploaded.

## Not built yet
Reed-Solomon repair of damaged QR chunks (designed in `.kiro/specs/page/`) and a typed-text fallback sheet. A damaged piece is currently detected and re-scanned instead of repaired. Real-printer and phone scan testing is still to do.

## How to run
```
npm install
npm run dev      # local dev server
npm run build    # static site in dist/
npm test         # 42 tests, including property-based tests (fast-check)
```

## How it was built
Specs, steering and the project plan live in `.kiro/` and `docs/`. The four specs (seal, split, page, restore) drive the module layout and the property tests in `tests/`. See `docs/kiro-writeup.md`.

## Safety
Use fake secrets while developing and testing (`data/sample-secrets.json`). Never put real keys in this repo.

## License
MIT. See `LICENSE`.
