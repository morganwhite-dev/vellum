import { div, evalPoly, mul } from "./gf256";

/** Evaluate one fresh degree-(k-1) polynomial per secret byte at x = 1..n. */
export function splitBytes(secret: Uint8Array, k: number, n: number): Uint8Array[] {
  const out: Uint8Array[] = Array.from({ length: n }, () => new Uint8Array(secret.length));
  const coeffs = new Uint8Array(k);
  const rnd = new Uint8Array(k - 1);
  for (let j = 0; j < secret.length; j++) {
    crypto.getRandomValues(rnd);
    coeffs[0] = secret[j];
    coeffs.set(rnd, 1);
    for (let x = 1; x <= n; x++) out[x - 1][j] = evalPoly(coeffs, x);
  }
  return out;
}

/** Lagrange interpolation at x = 0 from exactly k (index, payload) points. */
export function combineBytes(points: { index: number; payload: Uint8Array }[]): Uint8Array {
  const k = points.length;
  const len = points[0].payload.length;
  // Basis coefficients depend only on the x values.
  const basis = points.map((pi, i) => {
    let c = 1;
    for (let m = 0; m < k; m++) {
      if (m === i) continue;
      c = mul(c, div(points[m].index, points[i].index ^ points[m].index));
    }
    return c;
  });
  const out = new Uint8Array(len);
  for (let j = 0; j < len; j++) {
    let s = 0;
    for (let i = 0; i < k; i++) s ^= mul(points[i].payload[j], basis[i]);
    out[j] = s;
  }
  return out;
}
