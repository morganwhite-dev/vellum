// Systematic Reed-Solomon style erasure code over GF(256) using a Cauchy matrix.
// k data shards + m parity shards; ANY k of the k+m shards rebuild the data (a Cauchy matrix is MDS).
// Requires k + m <= 256. Parity row j, data column i: 1 / (x_j XOR y_i) with y_i = i and x_j = k + j.
import { div, mul } from "../split/gf256";

const coef = (k: number, j: number, i: number) => div(1, (k + j) ^ i);

export function encodeParity(data: Uint8Array[], m: number): Uint8Array[] {
  const k = data.length, len = data[0].length;
  if (k + m > 256) throw new RangeError("too many shards");
  return Array.from({ length: m }, (_, j) => {
    const p = new Uint8Array(len);
    for (let i = 0; i < k; i++) {
      const c = coef(k, j, i), d = data[i];
      for (let b = 0; b < len; b++) p[b] ^= mul(c, d[b]);
    }
    return p;
  });
}

/** shards: shard index -> bytes (0..k-1 data, k..k+m-1 parity). Returns the k data shards, or null if fewer than k known. */
export function recoverData(k: number, shards: Map<number, Uint8Array>): Uint8Array[] | null {
  const known = [...shards.keys()].sort((a, b) => a - b);
  if (known.length < k) return null;
  if (known.slice(0, k).every((s, i) => s === i)) return known.slice(0, k).map((s) => shards.get(s)!);
  const use = known.slice(0, k);
  const len = shards.get(use[0])!.length;
  // Build k x k matrix of the chosen shard rows, augmented with identity, then invert by Gauss-Jordan.
  const A = use.map((s) => {
    const row = new Uint8Array(2 * k);
    if (s < k) row[s] = 1; else for (let i = 0; i < k; i++) row[i] = coef(k, s - k, i);
    return row;
  });
  for (let r = 0; r < k; r++) A[r][k + r] = 1;
  for (let col = 0; col < k; col++) {
    let piv = col;
    while (piv < k && A[piv][col] === 0) piv++;
    if (piv === k) return null;
    [A[col], A[piv]] = [A[piv], A[col]];
    const inv = div(1, A[col][col]);
    for (let c = 0; c < 2 * k; c++) A[col][c] = mul(A[col][c], inv);
    for (let r = 0; r < k; r++) {
      const f = A[r][col];
      if (r === col || f === 0) continue;
      for (let c = 0; c < 2 * k; c++) A[r][c] ^= mul(f, A[col][c]);
    }
  }
  // data_i = sum_r Ainv[i][r] * shard_r
  return Array.from({ length: k }, (_, i) => {
    const out = new Uint8Array(len);
    for (let r = 0; r < k; r++) {
      const f = A[i][k + r];
      if (f === 0) continue;
      const sh = shards.get(use[r])!;
      for (let b = 0; b < len; b++) out[b] ^= mul(f, sh[b]);
    }
    return out;
  });
}
