import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { encodeChunks, parseChunk, randomSetId, CHUNK_BYTES } from "../../src/page/chunks";

const meta = { setId: "00112233aabbccdd", kind: "e" as const, k: 0, n: 0, index: 0 };

describe("chunks", () => {
  it("splits by size and parses back", () => {
    const data = Uint8Array.from({ length: CHUNK_BYTES * 2 + 5 }, (_, i) => i & 255);
    const cs = encodeChunks(data, meta);
    expect(cs).toHaveLength(3);
    expect(parseChunk(cs[2])!.data.length).toBe(5);
  });
  it("a flipped character is rejected", () => {
    const [c] = encodeChunks(new Uint8Array(50).fill(9), meta);
    const bad = c.slice(0, 30) + (c[30] === "a" ? "b" : "a") + c.slice(31);
    expect(parseChunk(bad)).toBeNull();
    expect(parseChunk("garbage")).toBeNull();
  });
  // **Feature: page, Property: chunk round-trip**
  it("round-trips any bytes", () => {
    fc.assert(fc.property(fc.uint8Array({ minLength: 1, maxLength: 2000 }), (d) => {
      const cs = encodeChunks(d, { ...meta, setId: randomSetId() }).map((t) => parseChunk(t)!);
      const joined = new Uint8Array(cs.reduce((n, c) => n + c.data.length, 0));
      let o = 0; for (const c of cs) { joined.set(c.data, o); o += c.data.length; }
      expect(Array.from(joined)).toEqual(Array.from(d));
    }), { numRuns: 100 });
  });
});
