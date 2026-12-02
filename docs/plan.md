# Vellum: build plan

Kiroween 2026, category **Resurrection**. Obsolete tech: paper backups (PaperBack, Rosetta Disk). Today's problem: losing keys, accounts and devices to hacks, ransomware and lockouts.

How we work: one phase at a time. Tick each task (`[x]`) as it is done. At every stopping point, update `docs/handoff.md` (see "Handoff rule" at the bottom).

Day numbers count from the day we start (6 days left at the start).

## Ground rules
- Fake keys only. Never read, paste or process the owner's real keys while building or demoing. The owner runs the finished tool on their own machine, offline.
- Everything runs in the browser, offline. No server, no accounts, no network calls with secret data.
- The `.kiro/` folder is committed and never added to `.gitignore`.
- The project must genuinely be built with Kiro (specs, steering, hooks). Claude Code may help plan and review, but the Kiro artifacts must come from real Kiro use.
- Judges' real-time test must work from the public URL with no login.

## Decisions to confirm (marked when settled)
- [ ] Stack: TypeScript + Vite, Vitest + fast-check for property-based tests, WebCrypto for encryption (proposed).
- [ ] Page code: QR-style chunks with outer erasure coding (reliable) vs custom dot grid (prettier, riskier). Decided at the Phase 2 gate.
- [ ] Encryption format: OpenSSL-compatible (`Salted__`, PBKDF2-SHA256, AES-256-CBC) so one page can be decrypted with a standard QR scanner and the `openssl` command, no app needed.

---

## Phase 0: Setup (Day 1, morning)
- [x] Install Kiro (IDE installed and signed in with AWS Builder ID)
- [ ] Open the project in Kiro
- [x] Create project skeleton: README.md, CLAUDE.md, .gitignore, .env.example, src/, tests/, docs/
- [x] Add MIT LICENSE (must show in the GitHub About box)
- [x] `git init` on `main`, first commit
- [x] Write steering files in `.kiro/steering/`: product.md (what and why), tech.md (stack, commands), security.md (fake-keys rule, offline rule, no secrets in logs), style.md (the Rosetta/ledger look)
- [x] Create `data/sample-secrets.json` with obviously fake keys for tests and demo
- [x] Create `docs/handoff.md` (started) and `docs/kiro-writeup.md` (notes for the judges, filled as we go)
- [x] Final check: `.kiro/` is not in `.gitignore`

## Phase 1: Specs in Kiro (Day 1, afternoon)
- [x] Spec 1 "Seal": passphrase encryption of secrets (requirements, design, tasks)
- [x] Spec 2 "Split": Shamir k-of-n shares across pages
- [x] Spec 3 "Page": encoding to printable page, damage tolerance, self-describing panel
- [x] Spec 4 "Restore": scan or upload pages, rebuild, decrypt
- [x] Mark which requirements get property-based tests (docs/pbt-map.md)
- [ ] Review specs together, fix gaps, then freeze

## Phase 2: Core engine and go/no-go gate (Day 2)
- [ ] Encrypt/decrypt module, OpenSSL-compatible format
- [ ] Test: our output decrypts with the real `openssl` command
- [ ] Shamir split/combine module
- [ ] Chunking plus erasure coding (so lost or damaged chunks can be rebuilt)
- [ ] Property-based tests:
  - [ ] encode then decode returns the original, for any input
  - [ ] any k of n shares rebuild; fewer than k reveal nothing useful
  - [ ] up to the allowed number of damaged chunks still decodes
  - [ ] a wrong passphrase never returns data
- [ ] **GATE:** print a test page (fake keys), photograph it with a phone, rebuild it. Pass: it decodes. Fail: switch to the simpler code format and re-test before moving on
- [ ] Update handoff file

## Phase 3: Printable page and restore (Day 3)
- [ ] Page layout: header, code area, title and date, share number ("page 2 of 3")
- [ ] "How to read this page" panel in plain English, plus the format spec and a short reference decoder
- [ ] Print stylesheet and PDF export
- [ ] Restore flow: upload photo or scan with camera, collect shares, enter passphrase, show result
- [ ] Wrong-page and missing-page errors in plain language
- [ ] Unit tests for the flows
- [ ] Update handoff file

## Phase 4: Design polish and demo features (Day 4)
- [ ] Visual identity: Rosetta-stone / old-ledger look, engraved headings, paper texture, the code as the centrepiece
- [ ] Backup wizard (add secrets, choose passphrase, choose n and k, preview pages)
- [ ] **Damage simulator:** spill, tear or fade a page on screen and watch it still decode (the demo moment)
- [ ] Empty, error and loading states
- [ ] Mobile layout (the iPhone is the camera)
- [ ] Accessibility pass (contrast, keyboard, screen-reader labels)
- [ ] Update handoff file

## Phase 5: Kiro features for the write-up (Days 2 to 4, in parallel)
- [ ] Hook: run tests on save
- [ ] Hook: block commits that contain real-looking keys
- [ ] Custom agent (for example a "page reviewer" that checks print output against the spec)
- [ ] MCP: decide whether to add a small server that exposes seal/split/restore to agents (optional)
- [ ] Use any relevant Kiro power; note what it changed
- [ ] Write the Kiro write-up: IDE vs CLI, specs vs vibe coding, steering strategy, hooks, MCP, property-based tests, powers
- [ ] Update handoff file

## Phase 6: Deploy and verify (Day 5)
- [ ] Deploy as a static site with a public URL
- [ ] Open the public URL on the iPhone and the iPad, run a full backup and restore
- [ ] Full physical test: real print, real phone scan
- [ ] All tests pass (unit and property-based)
- [ ] Repo check: public, MIT license visible, `.kiro/` present, README has run instructions
- [ ] Secrets check: no real keys anywhere in the repo or history
- [ ] Rerun the competitor scan (typewriter/paper-backup/rosetta in new Kiroween repos)
- [ ] Update handoff file

## Phase 7: Submission (Days 5 to 6)
- [ ] Demo video under 3 minutes, on the real devices, uploaded to YouTube as public (no copyrighted music)
- [ ] Devpost text: the 3-sentence description plus feature list
- [ ] Kiro write-up pasted in
- [ ] Logo and thumbnail: pick a direction (sketches: A page + keyhole, B wax seal, C torn page still readable; recommended C), export a clean 3:2 PNG for the Devpost thumbnail
- [ ] Social post, starting with `#KiroweenHackathon26`; add the URL to the submission
- [ ] Blog post mentioning Kiroween 2026; add the URL
- [ ] Student and Startup bonus details (LinkedIn, student email, school, startup site)
- [ ] Submit early, with Day 6 as buffer only
- [ ] Final handoff update

---

## Handoff rule
At every stopping point, update `docs/handoff.md` with: current phase, tasks done, task in progress, the exact next step, open questions, decisions made, and how to resume. Write it so someone with no memory of the chat can continue.
