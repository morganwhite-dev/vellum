# How Kiro was used on Vellum

Short and honest version first: **Kiro designed Vellum. The implementation was finished outside Kiro.** Kiro credits did not arrive before the deadline, so after the specs and steering were done and the first seal scaffolding was running in Kiro, the remaining code, tests and UI were written by hand from Kiro's specs with AI coding help outside Kiro. The specs are the source of truth for the code, and the tests trace back to the spec's correctness properties.

## Kiro apps used
- **Kiro IDE** (installed 2026-11-28): spec mode for all four specs, steering files, and the first seal scaffolding (`src/seal/crypto.ts`, `envelope.ts`, `format.ts`, `errors.ts`).
- Kiro CLI, Web and Crew: not used.

## Spec-driven development (the main use)
Four specs live in `.kiro/specs/`: `seal`, `split`, `page`, `restore` (requirements, design and tasks each, 87 tasks in total). Each was generated in Kiro spec mode from a prompt that pointed at the steering files, then audited by asking Kiro to check its own spec against a checklist.

What the spec process caught before any code existed:
- **seal:** a review found four real problems (a weak 10,000 PBKDF2 iteration count, an 8 vs 16 byte salt mismatch with OpenSSL, a requirement that contradicted the integrity check, and an error split the math cannot support). Kiro then verified the corrected spec line by line.
- **split:** zero-excluded polynomial coefficients (which would leak information), size math, skip-and-report for damaged pages, and header-consistency ordering were fixed in the spec.
- **page / restore:** restore was first written against guessed page rules; a re-sync pass made the specs agree (chunk format, per-group repair progress, kind branch).

Compared with vibe coding: the specs pinned down the byte formats, the error taxonomy, the check order and the property list up front, so the code could be written quickly and checked mechanically. Every module's tests are named after its spec properties.

## Steering
`.kiro/steering/` has `product.md`, `tech.md`, `security.md` and `style.md`. The strategy that mattered most was `security.md` and `tech.md`: fake secrets only, no network calls with secret data, no secrets in logs or errors, OpenSSL-compatible output, and property-based tests required for every round trip. Every spec prompt referenced them, so the specs inherited those rules without repeating them.

## Property-based testing (fast-check)
Property tests cover: seal round-trip, wrong passphrase never returns data, corruption always detected, fresh salt, envelope size (5 properties); split round-trip for any k-subset, larger subsets in any order, fewer than k never returns data, single-byte corruption always detected, fresh randomness, mixed sets rejected, skip-and-report (7 properties); chunk round-trip, erasure recovery from any loss up to the spare count, collector rebuild from shuffled and duplicated chunks, and rebuild after loss (page and restore).

## What differs from the spec (and why)
- **Repair code:** the page spec called for a Vandermonde matrix. The build uses a **Cauchy matrix** over GF(256), which is provably recoverable from any k of the k+m pieces, so the repair guarantee is a theorem rather than a lucky choice of points.
- **Chunk format:** the build's chunk header is a dot-separated text format (`VLP2`) rather than the spec's binary VLP1, to keep each QR payload plain text and easy to type or paste. Typed-text fallback sheets and 4-byte truncated hashes from the spec were not built; each chunk carries a CRC-32 instead.
- **Not built:** real-printer and phone scan verification at 300 dpi, and the typed fallback sheets.

## Hooks, custom agents, MCP, powers
Not used. Kiro credits did not arrive in time, and we chose to put the remaining hours into a working, tested product instead of claiming features we did not use.
