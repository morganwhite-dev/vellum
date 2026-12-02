# Kiro write-up (notes for the judges, filled as we go)

Add a dated note each time we use a Kiro feature. Be specific and honest about what helped and what did not.

## Kiro apps used
- IDE: installed 2026-11-28.

## Specs vs vibe coding
- 2026-11-28: Kiro (spec mode) generated the `seal` requirements, design and tasks from one prompt that referenced the steering files. A review found four real problems (weak 10,000 PBKDF2 iterations, an 8 vs 16 byte salt mismatch, a requirement that contradicted the integrity check, and an error message split that the math cannot support). Kiro then verified the corrected spec line by line (iterations, salt size, openssl flags, single error message) and reported PASS on all checks plus two cosmetic nits. Lesson: specs surface design mistakes before any code exists, and asking Kiro to audit its own spec against a checklist catches leftovers.

## Steering
Drafted `product.md`, `tech.md`, `security.md`, `style.md` in `.kiro/steering/` on 2026-11-28.

## Hooks
(notes)

## Custom agents
(notes)

## MCP
(notes)

## Property-based testing
(notes)

## Powers
(notes)
