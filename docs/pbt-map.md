# Property-based test map

Which requirements get property-based tests (fast-check, 100+ iterations each), by spec. Built from the `*(PBT ...)*` markers in each spec's `requirements.md`. Last checked 2026-12-01.

| Spec | Requirements with a PBT | What is checked |
|---|---|---|
| seal | 1.1, 1.2, 2.1, 2.3, 3.1, 3.2 | round-trip; fresh salt; any input size and bytes; wrong passphrase never returns data; any single-byte corruption errors |
| split | 1.4, 4.4, 5.1, 5.2, 5.3, 5.4 (+ skip-and-report, design Property 7) | any k-subset rebuilds; larger subsets in any order; fewer than k never returns data; mixed sets rejected; single-byte corruption detected; damaged pages skipped and reported |
| page | 1.5, 2.4, 3.4, 3.5, 3.6, 4.3, 4.4, 5.4, 6.1, 6.2, 6.3, 8.2 | round-trip any size and order; deterministic chunk count; up to the repair limit missing chunks always rebuild, more never returns wrong bytes; mixed pages rejected; layout never overflows; text fallback round-trips and catches a wrong character |
| restore | text entry, order and duplicates, progress, end to end, too much missing, wrong passphrase, state machine | any chunk order with duplicates gives the same result; progress never goes backwards; seal -> split -> page -> damage -> restore -> unseal returns the exact fake secret; no path reaches Unlocked without the right passphrase |

Totals in design docs: seal 6 properties, split 7, page 7, restore 8.
