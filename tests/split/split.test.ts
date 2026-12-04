import { describe, it, expect } from "vitest";
import { EXP, LOG, mul, inv, div } from "../../src/split/gf256";
import { split, combine, combineWithReport, InvalidThresholdError, InvalidShareCountError, NotASealedPageError, NotEnoughPagesError, MixedSetsError, DuplicateShareError, DamagedPageError } from "../../src/split/index";
import { decodeShare } from "../../src/split/format";

// Clearly fake envelope bytes (not a real seal output).
const fake = (n: number, seed = 7) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + seed) & 255);

describe("gf256", () => {
  it("matches published AES values", () => {
    expect(EXP[0]).toBe(1);
    expect(EXP[1]).toBe(3);
    expect(mul(0x53, 0xca)).toBe(0x01); // AES inverse pair
    expect(mul(0x57, 0x83)).toBe(0xc1); // FIPS-197 example
    expect(LOG[3]).toBe(1);
  });
  it("inv and div are consistent for all nonzero values", () => {
    for (let a = 1; a < 256; a++) {
      expect(mul(a, inv(a))).toBe(1);
      expect(div(a, a)).toBe(1);
    }
  });
});

describe("split validation", () => {
  const env = fake(64);
  it("rejects bad k, n and sizes with plain messages", async () => {
    await expect(split(env, 1, 3)).rejects.toBeInstanceOf(InvalidThresholdError);
    await expect(split(env, 256, 256)).rejects.toBeInstanceOf(InvalidThresholdError);
    await expect(split(env, 3, 2)).rejects.toBeInstanceOf(InvalidShareCountError);
    await expect(split(env, 2, 256)).rejects.toBeInstanceOf(InvalidShareCountError);
    await expect(split(fake(15), 2, 3)).rejects.toBeInstanceOf(NotASealedPageError);
    await expect(split(fake(100_065), 2, 3)).rejects.toBeInstanceOf(NotASealedPageError);
    await expect(split(env, 1, 3)).rejects.toThrow("The number of pages needed to unlock (k) must be between 2 and 255.");
  });
  it("share size is 51 + N", async () => {
    const shares = await split(env, 2, 3);
    expect(shares).toHaveLength(3);
    for (const s of shares) expect(s.bytes.length).toBe(51 + 64);
    expect(shares.map((s) => s.index)).toEqual([1, 2, 3]);
  });
});

describe("combine pipeline", () => {
  it("boundary sizes round-trip (16 and 100,064 bytes)", async () => {
    for (const size of [16, 100_064]) {
      const env = fake(size);
      const shares = await split(env, 3, 5);
      const out = await combine([shares[4].bytes, shares[0].bytes, shares[2].bytes]);
      expect(Array.from(out)).toEqual(Array.from(env));
    }
  });
  it("fewer than k -> NotEnoughPagesError with substitution", async () => {
    const shares = await split(fake(32), 3, 5);
    await expect(combine([shares[0].bytes, shares[1].bytes])).rejects.toThrow(
      "Not enough pages. You need 3 pages to unlock this backup; only 2 were provided."
    );
    await expect(combine([shares[0].bytes, shares[1].bytes])).rejects.toBeInstanceOf(NotEnoughPagesError);
  });
  it("duplicate index -> DuplicateShareError", async () => {
    const shares = await split(fake(32), 2, 3);
    await expect(combine([shares[0].bytes, shares[0].bytes])).rejects.toBeInstanceOf(DuplicateShareError);
  });
  it("different sets -> MixedSetsError", async () => {
    const a = await split(fake(32), 2, 3);
    const b = await split(fake(32), 2, 3);
    await expect(combine([a[0].bytes, b[1].bytes])).rejects.toBeInstanceOf(MixedSetsError);
  });
  it("damaged page is skipped and reported by position", async () => {
    const env = fake(40);
    const shares = await split(env, 2, 4);
    const bad = shares[1].bytes.slice();
    bad[30] ^= 0xff;
    const r = await combineWithReport([shares[0].bytes, bad, shares[2].bytes]);
    expect(Array.from(r.envelope)).toEqual(Array.from(env));
    expect(r.skipped).toEqual([2]);
  });
  it("damaged then too few -> DamagedPageError, not NotEnoughPagesError", async () => {
    const shares = await split(fake(40), 3, 4);
    const bad = shares[1].bytes.slice();
    bad[30] ^= 1;
    await expect(combine([shares[0].bytes, bad, shares[2].bytes])).rejects.toBeInstanceOf(DamagedPageError);
  });
  it("checksum skip happens before Set_Id check", async () => {
    const a = await split(fake(32), 2, 3);
    const b = await split(fake(32), 2, 3);
    const bad = b[0].bytes.slice();
    bad[20] ^= 1; // damaged page from another set is skipped, not reported as mixed
    const r = await combineWithReport([a[0].bytes, bad, a[1].bytes]);
    expect(r.skipped).toEqual([2]);
  });
  it("makes no network requests", async () => {
    const orig = globalThis.fetch;
    let called = false;
    globalThis.fetch = (() => { called = true; throw new Error("network"); }) as typeof fetch;
    try {
      const s = await split(fake(32), 2, 3);
      await combine([s[0].bytes, s[1].bytes]);
    } finally { globalThis.fetch = orig; }
    expect(called).toBe(false);
  });
  it("decodeShare rejects truncated and bad-magic input", async () => {
    const s = await split(fake(32), 2, 3);
    expect(await decodeShare(s[0].bytes.slice(0, 40))).toBeNull();
    const m = s[0].bytes.slice(); m[0] = 0;
    expect(await decodeShare(m)).toBeNull();
  });
});
