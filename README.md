# Vellum

Back up your digital life on paper. Encrypted, split across sheets, readable in 30 years.

Vellum turns recovery codes, passwords and wallet backups into an encrypted paper sheet. It can split one backup across several sheets so no single sheet reveals anything, and each sheet prints its own plain-English instructions for reading it. Everything runs offline in your browser.

Started during Kiroween 2026 as a Resurrection idea (obsolete tech: paper backups), now a standalone project. Specs and steering were written in Kiro; most of the code was written with Claude from those specs.

Live: https://morganwhite-dev.github.io/vellum/

## What works
- **Seal:** passphrase encryption in an OpenSSL-compatible envelope (PBKDF2-SHA256, 600,000 iterations, AES-256-CBC). A wrong passphrase and a damaged sheet give the same plain-English message.
- **Split:** optional Shamir sharing over GF(256), so any k of n sheets unlock the backup and fewer reveal nothing. Damaged sheets are detected and skipped.
- **Page:** the backup becomes numbered QR chunks laid out on printable US Letter sheets with a "how to read this sheet" panel (plus an `openssl` command for unsplit backups).
- **Repair:** every sheet carries spare pieces (an erasure code over GF(256), Cauchy matrix). Smudged, torn or unscanned pieces are rebuilt from the spares.
- **Restore:** each QR holds a link, so a normal phone camera opens Vellum and adds that piece (pieces are kept in the browser between scans). You can also scan in-app, upload photos or scans, or paste text. Pieces can arrive in any order, duplicates are fine, and progress shows per sheet. The secret stays hidden until you tap reveal and is wiped after 60 seconds.
- Runs entirely in the browser. Nothing is uploaded.

## Not built yet
A typed-text fallback sheet, and testing on a wide range of printers and phones. Note: the QR links point at the hosted site, so a copy of Vellum is needed to read a piece if that address is ever gone (the sheet's how-to panel and the OpenSSL-compatible seal cover that case for unsplit backups).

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
