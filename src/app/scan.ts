import jsQR from "jsqr";

function scanOne(img: ImageData, max: number, found: Set<string>) {
  const data = new Uint8ClampedArray(img.data);
  const work = new ImageData(data, img.width, img.height);
  for (let i = 0; i < max; i++) {
    const r = jsQR(work.data, work.width, work.height, { inversionAttempts: "dontInvert" });
    if (!r) break;
    found.add(r.data);
    const pts = [r.location.topLeftCorner, r.location.topRightCorner, r.location.bottomLeftCorner, r.location.bottomRightCorner];
    const pad = 6;
    const x0 = Math.max(0, Math.floor(Math.min(...pts.map((p) => p.x))) - pad), x1 = Math.min(work.width, Math.ceil(Math.max(...pts.map((p) => p.x))) + pad);
    const y0 = Math.max(0, Math.floor(Math.min(...pts.map((p) => p.y))) - pad), y1 = Math.min(work.height, Math.ceil(Math.max(...pts.map((p) => p.y))) + pad);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * work.width + x) * 4; data[o] = data[o + 1] = data[o + 2] = 255; data[o + 3] = 255; }
  }
}

function crop(img: ImageData, x: number, y: number, w: number, h: number): ImageData {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let row = 0; row < h; row++) {
    const src = ((y + row) * img.width + x) * 4;
    out.set(img.data.subarray(src, src + w * 4), row * w * 4);
  }
  return new ImageData(out, w, h);
}

function lum(img: ImageData, x: number, y: number): number {
  const o = (y * img.width + x) * 4;
  return img.data[o] * 0.3 + img.data[o + 1] * 0.59 + img.data[o + 2] * 0.11;
}

/** Runs of "empty" rows (or columns) at least minGap wide. Returns the cut positions between content bands. */
function bands(img: ImageData, axis: "x" | "y", minGap: number): [number, number][] {
  const len = axis === "y" ? img.height : img.width, other = axis === "y" ? img.width : img.height;
  const dark = new Array<boolean>(len);
  const tol = Math.max(1, Math.floor(other * 0.004));
  for (let i = 0; i < len; i++) {
    let n = 0;
    for (let j = 0; j < other; j += 1) if ((axis === "y" ? lum(img, j, i) : lum(img, i, j)) < 110) n++;
    dark[i] = n > tol;
  }
  const out: [number, number][] = [];
  let start = -1, gap = 0;
  for (let i = 0; i <= len; i++) {
    if (i < len && dark[i]) { if (start < 0) start = i; gap = 0; }
    else if (start >= 0) { gap++; if (gap >= minGap || i === len) { out.push([start, i - gap + 1]); start = -1; gap = 0; } }
  }
  return out;
}

function withBorder(img: ImageData, x: number, y: number, w: number, h: number): ImageData {
  const b = 24, W = w + 2 * b, H = h + 2 * b;
  const out = new Uint8ClampedArray(W * H * 4).fill(255);
  for (let row = 0; row < h; row++) {
    const src = ((y + row) * img.width + x) * 4;
    out.set(img.data.subarray(src, src + w * 4), ((row + b) * W + b) * 4);
  }
  return new ImageData(out, W, H);
}

function xyCut(img: ImageData, x: number, y: number, w: number, h: number, found: Set<string>, depth = 0) {
  if (w < 40 || h < 40) return;
  const region = withBorder(img, x, y, w, h);
  if (depth > 0 || w * h < 300 * 300) { scanOne(region, 2, found); }
  if (depth >= 4) return;
  const minGap = Math.max(6, Math.floor(Math.min(w, h) * 0.02));
  const ys = bands(region, "y", minGap), xs = bands(region, "x", minGap);
  if (ys.length > 1) { for (const [a, bb] of ys) xyCut(img, x, y + Math.max(0, a - 24), w, Math.min(h, bb - a), found, depth + 1); return; }
  if (xs.length > 1) { for (const [a, bb] of xs) xyCut(img, x + Math.max(0, a - 24), y, Math.min(w, bb - a), h, found, depth + 1); }
}

/** Find every QR code in an image. jsQR struggles when many codes share one image, so split the
 *  image along the white gutters between codes, scan each piece, then also try overlapping tiles. */
export function scanImageData(img: ImageData, max = 60): string[] {
  const found = new Set<string>();
  scanOne(img, 4, found);
  xyCut(img, 0, 0, img.width, img.height, found);
  for (const g of [2, 3]) {
    if (found.size >= max) break;
    const tw = Math.ceil(img.width / g), th = Math.ceil(img.height / g);
    const ow = Math.floor(tw * 0.35), oh = Math.floor(th * 0.35);
    for (let gy = 0; gy < g; gy++) for (let gx = 0; gx < g; gx++) {
      const x = Math.max(0, gx * tw - ow), y = Math.max(0, gy * th - oh);
      const w = Math.min(img.width - x, tw + 2 * ow), h = Math.min(img.height - y, th + 2 * oh);
      if (w > 60 && h > 60) scanOne(crop(img, x, y, w, h), 3, found);
    }
  }
  return [...found];
}

export async function scanFile(file: File): Promise<string[]> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 2600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  return scanImageData(ctx.getImageData(0, 0, c.width, c.height));
}

export function scanVideoFrame(video: HTMLVideoElement, canvas: HTMLCanvasElement): string[] {
  canvas.width = video.videoWidth; canvas.height = video.videoHeight;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(video, 0, 0);
  return scanImageData(ctx.getImageData(0, 0, canvas.width, canvas.height), 20);
}
