import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { encodeChunks, parseChunk, randomSetId, CHUNK_BYTES } from "../../src/page/chunks";

const meta = { setId: "00112233aabbccdd", kind: "e" as const, k: 0, n: 0, index: 0 };

describe("chunks", () => {
  it("splits by size and parses back", () => {
    const data = Uint8Array.from({ length: CHUNK_BYTES * 2 + 5 }, (_, i) => i & 255);
    const cs = encodeChunks(data, meta);
    expect(cs).toHaveLength(3 + 2); // 3 data chunks + MIN_PARITY spares
    expect(parseChunk(cs[2])!.dataLen).toBe(CHUNK_BYTES * 2 + 5);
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
      const dc = cs[0].dataCount;
      const joined = new Uint8Array(dc * CHUNK_BYTES);
      cs.slice(0, dc).forEach((c, i) => joined.set(c.data, i * CHUNK_BYTES));
      expect(Array.from(joined.subarray(0, cs[0].dataLen))).toEqual(Array.from(d));
    }), { numRuns: 100 });
  });
});
