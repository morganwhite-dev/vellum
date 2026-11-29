# Handoff

Update this file at every stopping point. Plain language, written for someone with no memory of the chat.

## Last updated
Day 1 (setup session). Phase 0 nearly done; no app code yet.

## Where we are
- Current phase: **Phase 0: Setup** (almost done; only "open the project in Kiro" left)
- Idea is locked: **Vellum**, entering **Resurrection**.

## Done
- Brainstormed and picked the idea after scanning about 200 Kiroween repos (teletext, BBS, dead-code "necromancers" and "haunted" apps are crowded; no paper-backup entry found).
- Wrote the phased plan: `docs/plan.md`.
- Phase 0 done: skeleton, MIT LICENSE, .gitignore (does not ignore .kiro), fake sample data, steering drafts (product, tech, security, style) in `.kiro/steering/`, git repo on `main` with first commit.
- Installed Kiro IDE; owner signed in with AWS Builder ID.
- Created this project folder.

## In progress
- Owner is finishing Kiro first-run setup (shell command prompt).

## Next step (exact)
Owner opens `~/Projects/vellum` in Kiro (File > Open Folder). Then start Phase 1: write the 4 specs in Kiro (Seal, Split, Page, Restore).

## Open questions
- Logo: three sketches shown (A page + keyhole, B wax seal, C torn page still readable). Not chosen yet. Added to Phase 7.
- Tagline: two-sentence favourite is "Back up your digital life on paper. Encrypted, split across pages, readable in 30 years." (not final).
- Stack and page-code format are proposed but not confirmed (see "Decisions to confirm" in plan.md).
- Confirm Student and Startup bonus details (who is on the team, startup site) before submission.
- Kiro IDE installed via Homebrew (/Applications/Kiro.app, 1.5.49). Owner still needs to open it once and sign in (cannot be done by the agent). Specs will be written in the IDE.

## Decisions made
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
