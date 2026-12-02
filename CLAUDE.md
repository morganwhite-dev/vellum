# Vellum: agent notes

Paper backups for digital secrets. Kiroween 2026, Resurrection. Read `docs/handoff.md` first, then `docs/plan.md`.

## Layout
- `src/` app code, `tests/` mirrors src, `docs/` plan, handoff, Kiro write-up notes
- `data/sample-secrets.json` fake secrets only
- `.kiro/` steering, specs, hooks (committed; never gitignore it)

## Commands
Not set up yet (Phase 2). Proposed: TypeScript + Vite, Vitest + fast-check.

## Hard rules
- Fake secrets only. Never read, ask for or process the owner's real keys.
- Fully offline: no network calls with secret data, no telemetry.
- Follow `~/.claude-second/skills/project-bootstrap/standards.md` (branches `type/short-name`, plain-sentence commits, the user merges).
- At every stopping point update `docs/handoff.md` and tick `docs/plan.md`.

## Decisions
- 2026-11-28: Name Vellum; category Resurrection; fallback idea if the Phase 2 scan test fails is the Fist + Two-Ink Typewriter.
- 2026-11-28: MIT license, copyright holder "Vellum contributors" (owner can change it).

- 2026-11-28: Kiro writes the specs, code, tests and hooks. Claude Code only reviews read-only, writes prompts for the owner to paste into Kiro, and updates docs/plan.md and docs/handoff.md. Never edit files the owner may have open in Kiro. Why: hackathon penalizes "insufficient use of Kiro".

## Status / next steps
See `docs/handoff.md`.
