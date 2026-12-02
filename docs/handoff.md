# Handoff

Update this file at every stopping point. Plain language, written for someone with no memory of the chat.

## Last updated
2026-12-01. Phase 1 nearly done: all four specs (seal, split, page, restore) are written, reviewed and consistent. Only the final freeze is left.

## Where we are
- Current phase: **Phase 1: Specs in Kiro** (4 of 4 specs written and reviewed; freeze pending)
- Idea is locked: **Vellum**, entering **Resurrection**.

## Done
- Brainstormed and picked the idea after scanning about 200 Kiroween repos (teletext, BBS, dead-code "necromancers" and "haunted" apps are crowded; no paper-backup entry found).
- Wrote the phased plan: `docs/plan.md`.
- Phase 0 done: skeleton, MIT LICENSE, .gitignore (does not ignore .kiro), fake sample data, steering drafts (product, tech, security, style) in `.kiro/steering/`, git repo on `main` with first commit.
- Installed Kiro IDE; owner signed in with AWS Builder ID.
- Created this project folder.

## In progress
- Spec 1 "seal": done. Requirements, design, tasks all consistent (600,000 iterations, 8-byte salt, one error message, binary 40-byte Integrity_Wrapper). Kiro verified it line by line.
- Spec 2 "split" (Shamir k-of-n over GF(256)): done. Requirements, design (7 properties incl. skip-and-report for damaged pages), tasks (20) all consistent after review fixes (no zero-excluded coefficients, size math 16..100,064 bytes, skip damaged pages, header-consistency check before the page count).
- Spec 3 "page": done (QR version 13 at level M, 256-byte payload, deterministic Reed-Solomon parity, up to 22 sheets). Spec 4 "restore": done and re-synced to the real page spec. Property-test map: docs/pbt-map.md.
- None of the specs is confirmed approved in Kiro by the owner, and no task has been run.

## Next step (exact)
1. Owner approves page and restore in Kiro (do NOT run any tasks yet) and pastes Kiro's Audit 2 summary (all four specs) if it lists any FAIL.
2. Freeze Phase 1: tick the last Phase 1 item in docs/plan.md.
3. Phase 2 (core engine + go/no-go scan gate): one Kiro prompt with built-in stops; Phase 2 ends with a real print and phone scan test (owner's printer and phone). Fallback idea if it fails: Fist + Two-Ink Typewriter.
4. Uncommitted work on `main` (specs, docs, CLAUDE.md). Commit on a `docs/` branch only on the owner's yes.
5. Check the Kiro credit email (may have gone to a private relay address); credit codes must be redeemed by Dec 4.

## Open questions
- Credit request form submitted (owner confirmed 2026-11-30). Still confirm the ID on it matches the Kiro account; credit codes must be redeemed by Dec 4.
- Logo: three sketches shown (A page + keyhole, B wax seal, C torn page still readable). Not chosen yet. Added to Phase 7.
- Tagline: two-sentence favourite is "Back up your digital life on paper. Encrypted, split across pages, readable in 30 years." (not final).
- Stack and page-code format are proposed but not confirmed (see "Decisions to confirm" in plan.md).
- Confirm Student and Startup bonus details (who is on the team, startup site) before submission.
- Kiro IDE installed via Homebrew (/Applications/Kiro.app, 1.5.49) and signed in. Specs are written in the IDE.

## Decisions made
- Official rules read (pasted by owner): submissions close **Dec 4, 2026, 2:00 pm PT**; "insufficient use of Kiro" can disqualify at judges' discretion; 5 equal criteria (20% each): Potential Impact, Technological Implementation (variety and depth of Kiro use, experimentation), Design, Innovation/Idea, Presentation; new projects only (built during the submission period); disclose pre-existing code. Kiro must do the bulk of the build and writes all specs, code, tests and hooks; the agent only reviews read-only and writes one prompt at a time for the owner to paste. Never edit files the owner may have open in Kiro. Do not mention Claude in docs/kiro-writeup.md or any judge-facing text.
- Agent delegation follows the global rules in ~/.claude-second/CLAUDE.md: Sonnet 5.5 medium for everyday builds, Opus 5.5 high for hard bugs or anything that failed once, Haiku for tiny jobs; Codex reviews any non-trivial change (no agent reviews its own code); multi-file work goes through the parent-orchestrator skill; every writer gets its own git worktree and branch; the user merges.
- Name: **Vellum** (was "Rosetta Page"; no Kiroween or paper-backup repo uses it, GitHub names are per owner so no conflict).
- Category: Resurrection only (one category per project).
- 2026-11-30: Page spec uses QR-style chunks (not a custom dot grid) laid out for US Letter, black and white. Dot grid is dropped unless the Phase 2 scan test fails.
- 2026-11-30: Owner says the Kiro credit request form is already submitted (deadline was Dec 1, 12:00 pm PT).
- Fake keys only during building and demo; the owner's real keys never go near the agent.
- Heliograph, typewriter, Countersign, Errata Slip, Workshop Manual and Last Edition were considered and not chosen. Fist + Two-Ink Typewriter remains the fallback if Vellum fails its Phase 2 gate.

## How to resume
1. Read `docs/plan.md` and this file.
2. Do the first unticked task in the current phase.
3. Tick it off in `docs/plan.md` as you go.
4. Update this file before stopping.
