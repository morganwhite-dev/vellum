import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { split, combine, combineWithReport, NotEnoughPagesError, MixedSetsError, DamagedPageError } from "../../src/split/index";
import { decodeShare } from "../../src/split/format";

// Fake envelopes: arbitrary bytes, 16..300 long (labelled fake, not real seals).
const envArb = fc.uint8Array({ minLength: 16, maxLength: 300 });
const kn = fc.integer({ min: 2, max: 6 }).chain((k) => fc.tuple(fc.constant(k), fc.integer({ min: k, max: 8 })));
const RUNS = { numRuns: 100 };
const eq = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

describe("split properties", () => {
  // **Feature: split, Property 1: Round-trip, any k-subset**
  it("P1 any k-subset rebuilds", async () => {
    await fc.assert(fc.asyncProperty(envArb, kn, fc.nat(), async (env, [k, n], seed) => {
      const shares = await split(env, k, n);
      const pick = [...shares].sort((a, b) => ((a.index * 2654435761 + seed) % 97) - ((b.index * 2654435761 + seed) % 97)).slice(0, k);
      expect(eq(await combine(pick.map((s) => s.bytes)), env)).toBe(true);
    }), RUNS);
  });

  // **Feature: split, Property 2: Larger subsets, any order**
  it("P2 k+1..n in any order rebuilds", async () => {
    await fc.assert(fc.asyncProperty(envArb, fc.integer({ min: 2, max: 5 }), fc.integer({ min: 1, max: 3 }), fc.infiniteStream(fc.nat()), async (env, k, extra, _s) => {
      const n = k + extra;
      const shares = await split(env, k, n);
      const rev = [...shares].reverse();
      expect(eq(await combine(rev.map((s) => s.bytes)), env)).toBe(true);
    }), RUNS);
  });

  // **Feature: split, Property 3: Fewer than k never returns data**
  it("P3 fewer than k throws NotEnoughPagesError", async () => {
    await fc.assert(fc.asyncProperty(envArb, kn, async (env, [k, n]) => {
      const shares = await split(env, k, n);
      for (let c = 1; c < k; c++) {
        await expect(combine(shares.slice(0, c).map((s) => s.bytes))).rejects.toBeInstanceOf(NotEnoughPagesError);
      }
    }), RUNS);
  });

  // **Feature: split, Property 4: Single-byte corruption always detected**
  it("P4 any flipped byte fails the checksum", async () => {
    await fc.assert(fc.asyncProperty(envArb, fc.nat(), fc.integer({ min: 1, max: 255 }), async (env, pos, mask) => {
      const [s] = await split(env, 2, 2);
      const bad = s.bytes.slice();
      bad[pos % bad.length] ^= mask;
      expect(await decodeShare(bad)).toBeNull();
    }), RUNS);
  });

  // **Feature: split, Property 5: Fresh randomness, same rebuild**
  it("P5 two splits differ yet both rebuild", async () => {
    await fc.assert(fc.asyncProperty(envArb, kn, async (env, [k, n]) => {
      const a = await split(env, k, n);
      const b = await split(env, k, n);
      expect(a[0].setId.some((v, i) => v !== b[0].setId[i])).toBe(true);
      expect(a[0].bytes.some((v, i) => v !== b[0].bytes[i])).toBe(true);
      expect(eq(await combine(a.slice(0, k).map((s) => s.bytes)), env)).toBe(true);
      expect(eq(await combine(b.slice(-k).map((s) => s.bytes)), env)).toBe(true);
    }), RUNS);
  });

  // **Feature: split, Property 6: Mixed sets rejected**
  it("P6 pages from two sets are rejected", async () => {
    await fc.assert(fc.asyncProperty(envArb, envArb, kn, async (e1, e2, [k, n]) => {
      const a = await split(e1, k, n);
      const b = await split(e2, k, n);
      const mixed = [a[0], b[1 % n], ...a.slice(2, k + 1)].map((s) => s.bytes);
      await expect(combine(mixed)).rejects.toBeInstanceOf(MixedSetsError);
    }), RUNS);
  });

  // **Feature: split, Property 7: Skip-and-report**
  it("P7 damaged pages skipped if k valid remain, else DamagedPageError", async () => {
    await fc.assert(fc.asyncProperty(envArb, kn, fc.integer({ min: 0, max: 3 }), fc.nat(), async (env, [k, n], bads, pos) => {
      const shares = await split(env, k, n);
      const dmg = Math.min(bads, n);
      const pages = shares.map((s, i) => {
        const b = s.bytes.slice();
        if (i < dmg) b[pos % b.length] ^= 0x5a;
        return b;
      });
      const validCount = n - dmg;
      if (validCount >= k) {
        const r = await combineWithReport(pages);
        expect(eq(r.envelope, env)).toBe(true);
        expect(r.skipped).toEqual(Array.from({ length: dmg }, (_, i) => i + 1));
      } else {
        await expect(combine(pages)).rejects.toBeInstanceOf(DamagedPageError);
      }
    }), RUNS);
  });
});
