import { describe, it, expect } from "vitest";
import fc from "fast-check";

describe("tooling smoke", () => {
  it("vitest runs", () => {
    expect(1 + 1).toBe(2);
  });

  it("fast-check runs one trivial property", () => {
    fc.assert(
      fc.property(fc.integer(), (n) => {
        return n + 0 === n;
      }),
      { numRuns: 10 }
    );
  });

  it("WebCrypto is available", () => {
    expect(globalThis.crypto).toBeDefined();
    expect(globalThis.crypto.subtle).toBeDefined();
    const buf = new Uint8Array(4);
    globalThis.crypto.getRandomValues(buf);
    expect(buf.length).toBe(4);
  });
});
