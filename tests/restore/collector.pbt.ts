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
