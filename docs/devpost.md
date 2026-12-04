# Devpost submission text (draft)

## Name
Vellum

## Tagline
Back up your digital life on paper. Encrypted, split across pages, readable in 30 years.

## Category
Resurrection

## Inspiration
Paper is the oldest backup medium we have, and the only one that still works when the cloud, the account and the hard drive are gone. People who know they should keep a recovery phrase on paper end up with a sticky note or a screenshot. We wanted to bring paper back properly: encrypted, damage tolerant, and readable by a stranger in thirty years.

## What it does
Vellum turns a digital secret (a seed phrase, recovery codes, a key) into printable paper pages.
- **Seal:** encrypts the secret with a passphrase in an OpenSSL-compatible envelope (PBKDF2-SHA256, 600,000 iterations, AES-256-CBC), with an integrity check so a wrong passphrase or damage always gives one clear message.
- **Split (optional):** Shamir secret sharing over GF(256). Make 3 pages and any 2 unlock it. One lost or stolen page reveals nothing.
- **Page:** each page becomes QR codes laid out on US Letter, with a plain-English "how to read this page" panel (and an `openssl` command for single-page backups).
- **Repair:** every page carries spare pieces (Reed-Solomon style erasure code over GF(256)). Smudged, torn or unscanned pieces are rebuilt.
- **Restore:** every QR is a link, so a normal phone camera opens Vellum and adds the piece. Or scan in-app, upload photos, or paste text. Pieces can arrive in any order. The secret stays hidden until you tap reveal and is wiped after 60 seconds.
Everything runs offline in the browser. Nothing is uploaded.

## How we built it
TypeScript + Vite static site, WebCrypto, Vitest and fast-check. Four Kiro specs (seal, split, page, restore) with steering files defined the byte formats, error taxonomy and correctness properties first. The code and tests follow them: 40+ tests including property-based tests for round trips, corruption detection, mixed sets, and repair up to the spare limit.

## How we used Kiro
See docs/kiro-writeup.md in the repo. Honest summary: specs and steering were written in Kiro spec mode and audited with Kiro; the first seal scaffolding came from Kiro. Credits did not arrive before the deadline, so the remaining implementation and the UI were finished outside Kiro from those specs.

## Challenges
- Keeping one error message for wrong passphrase vs damaged page without leaking which.
- Reading 12 QR codes from a single photo of a sheet (we split the image along the gutters between codes).
- A repair code that is provably recoverable from any k pieces (Cauchy matrix).

## What's next
Typed-text fallback sheets, wider print and phone scan testing, and a hardware-keyed option.

## Built with
TypeScript, Vite, WebCrypto, Vitest, fast-check, qrcode-generator (MIT), jsQR (Apache-2.0), Kiro

## Try it
Use fake data only: fill the sample, seal it, then use "Simulate damage" on the Restore tab.

## Bonus prizes to tick
Best Student Project (needs LinkedIn, student email, year/degree, school), Best Startup Project (founder confirmation, LinkedIn, site), Social Blitz (post with #KiroweenHackathon26 first), Bonus Blog, Best Demo.
