// Page chunks: a backup (envelope or share) is cut into small text chunks, each one a QR code.
// Format (dot separated):  VLP1.setId.kind.k.n.index.chunk.total.data.crc
//   kind: "e" envelope (index 0) or "s" share; data: base64url; crc: CRC-32 hex of everything before it.
export const CHUNK_BYTES = 180;

export interface ChunkMeta {
  setId: string; // 16 hex chars
  kind: "e" | "s";
  k: number;
  n: number;
  index: number;
}
export interface Chunk extends ChunkMeta {
  chunk: number;
  total: number;
  data: Uint8Array;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

export function crc32(s: string): string {
  let c = 0xffffffff;
  for (let i = 0; i < s.length; i++) c = CRC_TABLE[(c ^ s.charCodeAt(i)) & 255] ^ (c >>> 8);
  return ((c ^ 0xffffffff) >>> 0).toString(16).padStart(8, "0");
}

export function toB64Url(b: Uint8Array): string {
  let s = "";
  for (const v of b) s += String.fromCharCode(v);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function fromB64Url(t: string): Uint8Array {
  const s = atob(t.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
export const toHex = (b: Uint8Array) => Array.from(b, (v) => v.toString(16).padStart(2, "0")).join("");

export function randomSetId(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(8)));
}

export function encodeChunks(data: Uint8Array, meta: ChunkMeta): string[] {
  const total = Math.max(1, Math.ceil(data.length / CHUNK_BYTES));
  const out: string[] = [];
  for (let i = 0; i < total; i++) {
    const part = data.subarray(i * CHUNK_BYTES, (i + 1) * CHUNK_BYTES);
    const body = ["VLP1", meta.setId, meta.kind, meta.k, meta.n, meta.index, i, total, toB64Url(part)].join(".");
    out.push(body + "." + crc32(body));
  }
  return out;
}

/** Returns null when the text is not a valid, undamaged chunk. */
export function parseChunk(text: string): Chunk | null {
  const parts = text.trim().split(".");
  if (parts.length !== 10 || parts[0] !== "VLP1") return null;
  const crc = parts[9];
  if (crc32(parts.slice(0, 9).join(".")) !== crc) return null;
  const [, setId, kind, k, n, index, chunk, total, b64] = parts;
  if (kind !== "e" && kind !== "s") return null;
  if (!/^[0-9a-f]{16}$/.test(setId)) return null;
  const nums = [k, n, index, chunk, total].map(Number);
  if (nums.some((v) => !Number.isInteger(v) || v < 0)) return null;
  if (nums[4] < 1 || nums[3] >= nums[4]) return null;
  let data: Uint8Array;
  try { data = fromB64Url(b64); } catch { return null; }
  return { setId, kind, k: nums[0], n: nums[1], index: nums[2], chunk: nums[3], total: nums[4], data };
}
