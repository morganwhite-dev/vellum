# Blog post draft (Bonus Blog Prize)

Publish on any third-party platform (dev.to, Medium, Hashnode) today, and say it was written as part of the Kiroween 2026 hackathon.

---

**Title:** Bringing paper backups back: building Vellum for Kiroween 2026

*Written as part of the Kiroween 2026 hackathon.*

Most of us keep our recovery keys in a file on the same laptop they protect. When the laptop dies, so do the keys. Paper is the oldest backup there is, and it fails in ways people understand. Vellum is my attempt to bring it back properly.

**What it does.** You paste a secret and choose a passphrase. Vellum seals it in an OpenSSL-compatible envelope (PBKDF2-SHA256, AES-256-CBC), optionally splits it with Shamir secret sharing so any 2 of 3 pages unlock it, and lays it out as QR squares on a printable page with a plain-English "how to read this" panel. Spare pieces mean a stained or torn square gets rebuilt. Every square is a link, so a normal phone camera opens Vellum and adds the piece. Everything runs in the browser and nothing is uploaded.

**Working with Kiro.** I started in spec mode. Four specs (seal, split, page, restore) forced me to write down the byte formats, the error taxonomy and the correctness properties before any code existed. Steering files kept every later step consistent. Property-based tests then checked the claims the specs made: round trips, corruption detection, mixed page sets, and repair up to the spare limit.

**How the work split.** Kiro produced the specs, the steering files and the first seal scaffold. Claude wrote the rest of the implementation, the tests and the interface from those specs.

**What I learned.** Writing the failure cases first is the part that stuck. The wrong-passphrase and damaged-page cases give the same message by design, and that decision lived in a spec before it lived in code.

Try it: https://morganwhite-dev.github.io/vellum/ and the code: https://github.com/morganwhite-dev/vellum
