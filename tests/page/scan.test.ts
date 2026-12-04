import { describe, it, expect } from "vitest";
import qrcode from "qrcode-generator";
import { encodeChunks, randomSetId } from "../../src/page/chunks";
import { scanImageData } from "../../src/app/scan";
import { Collector } from "../../src/restore/collector";

class FakeImageData { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} }
(globalThis as unknown as { ImageData: unknown }).ImageData ??= FakeImageData;

// Rasterise a 3x4 grid of QR codes like the printed sheet (white page, black modules).
function sheet(texts: string[], scale = 4) {
  const cell = 330, cols = 3, rows = 4;
  const W = cols * cell, H = rows * cell;
  const px = new Uint8ClampedArray(W * H * 4).fill(255);
  texts.forEach((t, idx) => {
    const q = qrcode(0, "M"); q.addData(t, "Byte"); q.make();
    const n = q.getModuleCount();
    const ox = (idx % cols) * cell + 20, oy = Math.floor(idx / cols) * cell + 20;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c))
      for (let y = 0; y < scale; y++) for (let x = 0; x < scale; x++) {
        const o = ((oy + r * scale + y) * W + ox + c * scale + x) * 4; px[o] = px[o + 1] = px[o + 2] = 0;
      }
  });
  return new ImageData(px, W, H);
}

describe("scanner", () => {
  it("reads all 12 QR codes from one sheet image and rebuilds the backup", async () => {
    const env = crypto.getRandomValues(new Uint8Array(12 * 180 - 30)); // fake bytes -> 12 chunks
    const cs = encodeChunks(env, { setId: randomSetId(), kind: "e", k: 0, n: 0, index: 0 });
    expect(cs.length).toBeGreaterThanOrEqual(12);
    const found = scanImageData(sheet(cs.slice(0, 12)));
    expect(found.length).toBe(12);
    const c = new Collector(); found.forEach((t) => c.add(t));
    expect(Array.from((await c.rebuild())!)).toEqual(Array.from(env));
  });
});
