# Handoff

Update this file at every stopping point. Plain language, written for someone with no memory of the chat.

## Last updated
Day 1 (spec session). Phase 0 done; Phase 1 in progress (Spec 1 "seal" written and corrected; awaiting owner approval in Kiro).

## Where we are
- Current phase: **Phase 1: Specs in Kiro** (Spec 1 of 4 "seal" done)
- Idea is locked: **Vellum**, entering **Resurrection**.

## Done
- Brainstormed and picked the idea after scanning about 200 Kiroween repos (teletext, BBS, dead-code "necromancers" and "haunted" apps are crowded; no paper-backup entry found).
- Wrote the phased plan: `docs/plan.md`.
- Phase 0 done: skeleton, MIT LICENSE, .gitignore (does not ignore .kiro), fake sample data, steering drafts (product, tech, security, style) in `.kiro/steering/`, git repo on `main` with first commit.
- Installed Kiro IDE; owner signed in with AWS Builder ID.
- Created this project folder.

## In progress
- Spec 1 "seal": Kiro generated requirements, design and tasks; corrections applied (600,000 iterations, 8-byte salt, dropped plain-openssl acceptance, one merged error message). Owner should review and approve in Kiro.

## Next step (exact)
Owner approves the seal spec in Kiro (do NOT run its tasks yet). Then write Spec 2 "split" (Shamir k-of-n) in Kiro with one prompt, review it, and repeat for "page" and "restore".

## Open questions
- Confirm the credit request form used the Kiro user ID or AWS account ID that matches the Kiro account (rules: incorrect IDs may not be approved). Deadline Dec 1, 12:00 pm PT; credit codes must be redeemed by Dec 4.
- Logo: three sketches shown (A page + keyhole, B wax seal, C torn page still readable). Not chosen yet. Added to Phase 7.
- Tagline: two-sentence favourite is "Back up your digital life on paper. Encrypted, split across pages, readable in 30 years." (not final).
- Stack and page-code format are proposed but not confirmed (see "Decisions to confirm" in plan.md).
- Confirm Student and Startup bonus details (who is on the team, startup site) before submission.
- Kiro IDE installed via Homebrew (/Applications/Kiro.app, 1.5.49). Owner still needs to open it once and sign in (cannot be done by the agent). Specs will be written in the IDE.

## Decisions made
- Official rules read (pasted by owner): submissions close **Dec 4, 2026, 2:00 pm PT**; "insufficient use of Kiro" can disqualify at judges' discretion; 5 equal criteria (20% each): Potential Impact, Technological Implementation (variety and depth of Kiro use, experimentation), Design, Innovation/Idea, Presentation; new projects only (built during the submission period); disclose pre-existing code. Kiro must do the bulk of the build; Claude Code does reviews and small corrections and is logged in docs/kiro-writeup.md.
- Agent delegation follows the global rules in ~/.claude-second/CLAUDE.md: Sonnet 5.5 medium for everyday builds, Opus 5.5 high for hard bugs or anything that failed once, Haiku for tiny jobs; Codex reviews any non-trivial change (no agent reviews its own code); multi-file work goes through the parent-orchestrator skill; every writer gets its own git worktree and branch; the user merges.
- Name: **Vellum** (was "Rosetta Page"; no Kiroween or paper-backup repo uses it, GitHub names are per owner so no conflict).
- Category: Resurrection only (one category per project).
- Fake keys only during building and demo; the owner's real keys never go near the agent.
- Heliograph, typewriter, Countersign, Errata Slip, Workshop Manual and Last Edition were considered and not chosen. Fist + Two-Ink Typewriter remains the fallback if Vellum fails its Phase 2 gate.

## How to resume
1. Read `docs/plan.md` and this file.
2. Do the first unticked task in the current phase.
3. Tick it off in `docs/plan.md` as you go.
4. Update this file before stopping.
