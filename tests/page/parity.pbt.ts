import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { encodeParity, recoverData } from "../../src/page/parity";

describe("parity (erasure code)", () => {
  // **Feature: page, Property: any k of k+m shards rebuild the data (repair limit = parity count)**
  it("recovers from any loss of up to m shards", async () => {
    await fc.assert(fc.property(
      fc.integer({ min: 1, max: 40 }), fc.integer({ min: 1, max: 15 }), fc.integer({ min: 1, max: 30 }), fc.infiniteStream(fc.nat()),
      (k, m, len, rnd) => {
        const data = Array.from({ length: k }, () => Uint8Array.from({ length: len }, () => Math.floor(Math.random() * 256)));
        const all = [...data, ...encodeParity(data, m)];
        const idx = all.map((_, i) => i);
        // drop up to m shards, chosen pseudo-randomly
        const drop = new Set<number>();
        const it = rnd[Symbol.iterator]();
        for (let d = 0; d < m; d++) drop.add(it.next().value % all.length);
        const have = new Map(idx.filter((i) => !drop.has(i)).map((i) => [i, all[i]] as const));
        const rec = recoverData(k, have)!;
        expect(rec).not.toBeNull();
        rec.forEach((r, i) => expect(Array.from(r)).toEqual(Array.from(data[i])));
      }), { numRuns: 100 });
  });
  it("cannot recover with fewer than k shards", () => {
    const data = [new Uint8Array([1, 2]), new Uint8Array([3, 4]), new Uint8Array([5, 6])];
    const par = encodeParity(data, 2);
    expect(recoverData(3, new Map([[0, data[0]], [3, par[0]]]))).toBeNull();
  });
});
