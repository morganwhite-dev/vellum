import { describe, it, expect } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { seal, unseal, WrongPassphraseError, CorruptPageError, USER_MESSAGE } from "../../src/seal/index";

const enc = new TextEncoder();
const secret = enc.encode("FAKE-SEED: abandon ability able about above absent absorb abstract");

describe("seal", () => {
  it("round-trips and uses the OpenSSL envelope shape", async () => {
    const env = await seal(secret, "correct horse");
    expect(new TextDecoder().decode(env.slice(0, 8))).toBe("Salted__");
    expect(Array.from(await unseal(env, "correct horse"))).toEqual(Array.from(secret));
  }, 30000);
  it("size is 16 + padded(40 + secret)", async () => {
    const env = await seal(secret, "pw");
    expect(env.length).toBe(16 + Math.ceil((40 + secret.length + 1) / 16) * 16);
  });
  it("wrong passphrase gives the single user message", async () => {
    const env = await seal(secret, "right");
    for (let i = 0; i < 5; i++) {
      const err = await unseal(env, "wrong" + i).catch((e) => e);
      expect(err).toBeInstanceOf(WrongPassphraseError);
      expect(err.userMessage).toBe(USER_MESSAGE);
    }
  }, 60000);
  it("damage gives the same message", async () => {
    const env = await seal(secret, "pw");
    const bad = env.slice(); bad[env.length - 1] ^= 1;
    const err = await unseal(bad, "pw").catch((e) => e);
    expect([WrongPassphraseError, CorruptPageError].some((c) => err instanceof c)).toBe(true);
    expect(err.userMessage).toBe(USER_MESSAGE);
    const short = await unseal(env.slice(0, 10), "pw").catch((e) => e);
    expect(short.userMessage).toBe(USER_MESSAGE);
  }, 30000);
  it("two seals of the same secret differ (fresh salt)", async () => {
    const a = await seal(secret, "pw"); const b = await seal(secret, "pw");
    expect(Array.from(a)).not.toEqual(Array.from(b));
  }, 30000);
  it("rejects empty and oversize secrets", async () => {
    await expect(seal(new Uint8Array(0), "pw")).rejects.toThrow();
    await expect(seal(new Uint8Array(100_001), "pw")).rejects.toThrow();
  });
  const hasOpenssl = spawnSync("openssl", ["version"]).status === 0;
  it.skipIf(!hasOpenssl)("openssl decrypts the envelope (wrapper stripped by hand)", async () => {
    const env = await seal(secret, "pw-test");
    const out = execFileSync("openssl", ["enc", "-d", "-aes-256-cbc", "-pbkdf2", "-iter", "600000", "-md", "sha256", "-pass", "pass:pw-test"], { input: Buffer.from(env) });
    expect(Buffer.from(out).subarray(40).toString()).toBe(new TextDecoder().decode(secret));
  }, 30000);
});
