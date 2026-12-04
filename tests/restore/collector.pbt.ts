import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { Collector } from "../../src/restore/collector";
import { encodeChunks, randomSetId } from "../../src/page/chunks";
import { split } from "../../src/split/index";

const shuffle = <T,>(a: T[], seed: number) => [...a].sort((x, y) => ((String(x).length * 7919 + seed) % 13) - ((String(y).length * 31 + seed) % 11));

describe("collector", () => {
  // **Feature: restore, Property: any order, with duplicates, rebuilds an unsplit backup**
  it("rebuilds an envelope from shuffled, duplicated chunks", async () => {
    await fc.assert(fc.asyncProperty(fc.uint8Array({ minLength: 16, maxLength: 900 }), fc.nat(), async (env, seed) => {
      const cs = encodeChunks(env, { setId: randomSetId(), kind: "e", k: 0, n: 0, index: 0 });
      const c = new Collector();
      expect(await c.rebuild()).toBeNull();
      for (const t of shuffle([...cs, ...cs.slice(0, 2)], seed)) c.add(t);
      expect(Array.from((await c.rebuild())!)).toEqual(Array.from(env));
    }), { numRuns: 100 });
  });
  // **Feature: restore, Property: k of n split pages rebuild; fewer do not**
  it("rebuilds a split backup from any k pages only", async () => {
    await fc.assert(fc.asyncProperty(fc.uint8Array({ minLength: 16, maxLength: 400 }), async (env) => {
      const shares = await split(env, 2, 3);
      const mk = (i: number) => encodeChunks(shares[i].bytes, { setId: Array.from(shares[i].setId, (b) => b.toString(16).padStart(2, "0")).join(""), kind: "s", k: 2, n: 3, index: shares[i].index });
      const one = new Collector(); mk(0).forEach((t) => one.add(t));
      expect(await one.rebuild()).toBeNull();
      const two = new Collector(); [...mk(2), ...mk(0)].forEach((t) => two.add(t));
      expect(Array.from((await two.rebuild())!)).toEqual(Array.from(env));
    }), { numRuns: 100 });
  });
  it("reports damaged and duplicate chunks", () => {
    const [t] = encodeChunks(new Uint8Array(20), { setId: randomSetId(), kind: "e", k: 0, n: 0, index: 0 });
    const c = new Collector();
    expect(c.add(t)).toBe("added");
    expect(c.add(t)).toBe("duplicate");
    expect(c.add("nope")).toBe("damaged");
  });
});

describe("collector repair", () => {
  // **Feature: restore, Property: pages rebuild when pieces are missing, up to the repair limit**
  it("rebuilds an envelope after losing up to the spare count of pieces", async () => {
    await fc.assert(fc.asyncProperty(fc.uint8Array({ minLength: 16, maxLength: 3000 }), fc.nat(), async (env, seed) => {
      const cs = encodeChunks(env, { setId: randomSetId(), kind: "e", k: 0, n: 0, index: 0 });
      const dc = Math.ceil(env.length / 180);
      const spare = cs.length - dc;
      const lose = new Set<number>();
      for (let i = 0; i < spare; i++) lose.add((seed * 7 + i * 13) % cs.length);
      const c = new Collector();
      cs.forEach((t, i) => { if (!lose.has(i)) c.add(t); });
      expect(Array.from((await c.rebuild())!)).toEqual(Array.from(env));
    }), { numRuns: 100 });
  });
  it("reports repaired status and does not rebuild past the limit", async () => {
    const env = crypto.getRandomValues(new Uint8Array(900));
    const cs = encodeChunks(env, { setId: randomSetId(), kind: "e", k: 0, n: 0, index: 0 }); // 5 data + 2 spare
    const ok = new Collector(); cs.slice(1).forEach((t) => ok.add(t)); // lose 1
    expect(ok.status()[0].repaired).toBe(true);
    expect((await ok.rebuild())!.length).toBe(900);
    const bad = new Collector(); cs.slice(3).forEach((t) => bad.add(t)); // lose 3 > 2 spare
    expect(bad.status()[0].complete).toBe(false);
    expect(await bad.rebuild()).toBeNull();
  });
  it("handles a large backup split into several groups", async () => {
    const env = Uint8Array.from({ length: 100_064 }, (_, i) => (i * 131 + 17) & 255);
    const cs = encodeChunks(env, { setId: randomSetId(), kind: "e", k: 0, n: 0, index: 0 });
    const c = new Collector(); cs.forEach((t, i) => { if (i % 5 !== 3) c.add(t); });
    expect(Array.from((await c.rebuild())!)).toEqual(Array.from(env));
  });
});
