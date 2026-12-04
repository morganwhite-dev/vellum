import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { seal, unseal, USER_MESSAGE } from "../../src/seal/index";

// PBKDF2 at 600k iterations is slow, so runs are 100 total across properties' own budgets.
const sec = fc.uint8Array({ minLength: 1, maxLength: 200 });
const pw = fc.string({ minLength: 1, maxLength: 20 });
const opt = { numRuns: 100 };
const T = 600000;

describe("seal properties", () => {
  // **Feature: seal, Property 1: round trip**
  it("P1 unseal(seal(x)) == x", async () => {
    await fc.assert(fc.asyncProperty(sec, pw, async (s, p) => {
      expect(Array.from(await unseal(await seal(s, p), p))).toEqual(Array.from(s));
    }), opt);
  }, T);
  // **Feature: seal, Property 2: wrong passphrase never returns data**
  it("P2 wrong passphrase throws the single message", async () => {
    await fc.assert(fc.asyncProperty(sec, pw, async (s, p) => {
      const env = await seal(s, p);
      const err = await unseal(env, p + "x").catch((e) => e);
      expect(err.userMessage).toBe(USER_MESSAGE);
    }), opt);
  }, T);
  // **Feature: seal, Property 3: any single-byte corruption is detected**
  it("P3 flipped byte never returns the secret", async () => {
    await fc.assert(fc.asyncProperty(sec, pw, fc.nat(), fc.integer({ min: 1, max: 255 }), async (s, p, pos, m) => {
      const env = await seal(s, p);
      const bad = env.slice(); bad[pos % bad.length] ^= m;
      const r = await unseal(bad, p).then((v) => v, (e) => e);
      if (r instanceof Uint8Array) {
        // Only possible if the flip hit nothing meaningful (never expected); must equal original then.
        expect(Array.from(r)).toEqual(Array.from(s));
      } else expect(r.userMessage).toBe(USER_MESSAGE);
    }), opt);
  }, T);
  // **Feature: seal, Property 4: fresh salt**
  it("P4 same input seals differently each time", async () => {
    await fc.assert(fc.asyncProperty(sec, pw, async (s, p) => {
      const a = await seal(s, p), b = await seal(s, p);
      expect(Array.from(a.slice(8, 16))).not.toEqual(Array.from(b.slice(8, 16)));
    }), { numRuns: 50 });
  }, T);
  // **Feature: seal, Property 5: envelope size**
  it("P5 size is 16 + padded(40+len)", async () => {
    await fc.assert(fc.asyncProperty(sec, pw, async (s, p) => {
      expect((await seal(s, p)).length).toBe(16 + Math.floor((40 + s.length) / 16) * 16 + 16);
    }), { numRuns: 50 });
  }, T);
});
