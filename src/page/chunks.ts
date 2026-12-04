// Page chunks: a backup (envelope or share) is cut into small text chunks, each one a QR code.
// Each group of up to DATA_PER_GROUP data chunks gets PARITY_RATIO extra parity chunks (Reed-Solomon
// style erasure code), so a page still rebuilds when some chunks are smudged, torn or never scanned.
// Format (dot separated):  VLP2.setId.kind.k.n.index.group.shard.dataCount.parityCount.dataLen.data.crc
//   kind: "e" envelope (index 0) or "s" share; shard 0..dataCount+parityCount-1; dataLen = real bytes in the group;
//   data: base64url; crc: CRC-32 hex of everything before it.
import { encodeParity } from "./parity";

export const CHUNK_BYTES = 180;
export const PARITY_RATIO = 0.3;
export const MIN_PARITY = 2;
export const DATA_PER_GROUP = 196; // 196 + ceil(0.3 * 196) = 255 shards, the field limit for one group

export interface ChunkMeta {
  setId: string; // 16 hex chars
  kind: "e" | "s";
  k: number;
  n: number;
  index: number;
}
export interface Chunk extends ChunkMeta {
  group: number;
  shard: number;
  dataCount: number;
  parityCount: number;
  dataLen: number;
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

export const parityFor = (dataCount: number) => Math.max(MIN_PARITY, Math.ceil(dataCount * PARITY_RATIO));

export function encodeChunks(data: Uint8Array, meta: ChunkMeta): string[] {
  const out: string[] = [];
  const groupBytes = DATA_PER_GROUP * CHUNK_BYTES;
  const groups = Math.max(1, Math.ceil(data.length / groupBytes));
  for (let g = 0; g < groups; g++) {
    const part = data.subarray(g * groupBytes, (g + 1) * groupBytes);
    const dataCount = Math.max(1, Math.ceil(part.length / CHUNK_BYTES));
    const parityCount = Math.min(parityFor(dataCount), 256 - dataCount);
    const shards: Uint8Array[] = Array.from({ length: dataCount }, (_, i) => {
      const s = new Uint8Array(CHUNK_BYTES);
      s.set(part.subarray(i * CHUNK_BYTES, (i + 1) * CHUNK_BYTES));
      return s;
    });
    const all = [...shards, ...encodeParity(shards, parityCount)];
    all.forEach((s, shard) => {
      const body = ["VLP2", meta.setId, meta.kind, meta.k, meta.n, meta.index, g, shard, dataCount, parityCount, part.length, toB64Url(s)].join(".");
      out.push(body + "." + crc32(body));
    });
  }
  return out;
}

/** Returns null when the text is not a valid, undamaged chunk. */
export function parseChunk(text: string): Chunk | null {
  const parts = text.trim().split(".");
  if (parts.length !== 13 || parts[0] !== "VLP2") return null;
  if (crc32(parts.slice(0, 12).join(".")) !== parts[12]) return null;
  const [, setId, kind, k, n, index, group, shard, dc, pc, len, b64] = parts;
  if (kind !== "e" && kind !== "s") return null;
  if (!/^[0-9a-f]{16}$/.test(setId)) return null;
  const nums = [k, n, index, group, shard, dc, pc, len].map(Number);
  if (nums.some((v) => !Number.isInteger(v) || v < 0)) return null;
  const [kk, nn, ii, gg, ss, dataCount, parityCount, dataLen] = nums;
  if (dataCount < 1 || ss >= dataCount + parityCount || dataCount + parityCount > 256) return null;
  let data: Uint8Array;
  try { data = fromB64Url(b64); } catch { return null; }
  if (data.length !== CHUNK_BYTES) return null;
  return { setId, kind, k: kk, n: nn, index: ii, group: gg, shard: ss, dataCount, parityCount, dataLen, data };
}
