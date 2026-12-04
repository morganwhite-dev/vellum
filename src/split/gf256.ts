// GF(2^8) arithmetic with the AES reduction polynomial 0x11B, generator 3.
export const EXP = new Uint8Array(512);
export const LOG = new Uint8Array(256);

(function build() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    // multiply by 3: x*2 XOR x, reduced by 0x11B
    let x2 = x << 1;
    if (x2 & 0x100) x2 ^= 0x11b;
    x = x2 ^ x;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

export function mul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return EXP[LOG[a] + LOG[b]];
}

export function inv(a: number): number {
  if (a === 0) throw new Error("zero has no inverse");
  return EXP[255 - LOG[a]];
}

export function div(a: number, b: number): number {
  return mul(a, inv(b));
}

/** Horner evaluation: coeffs[0] is the constant term. */
export function evalPoly(coeffs: Uint8Array, x: number): number {
  let y = coeffs[coeffs.length - 1];
  for (let i = coeffs.length - 2; i >= 0; i--) y = mul(y, x) ^ coeffs[i];
  return y;
}
