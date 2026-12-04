// VLS1 share format: magic 4 | Set_Id 8 | k 1 | n 1 | index 1 | len 4 BE | payload N | sha256 32
export const MAGIC = new Uint8Array([0x56, 0x4c, 0x53, 0x31]); // "VLS1"
export const HEADER_LEN = 19;
export const CHECKSUM_LEN = 32;

export interface Share {
  bytes: Uint8Array;
  setId: Uint8Array;
  k: number;
  n: number;
  index: number;
}

export interface ParsedShare {
  setId: Uint8Array;
  k: number;
  n: number;
  index: number;
  length: number;
  payload: Uint8Array;
}

async function sha256(data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", data as BufferSource));
}

export async function encodeShare(
  setId: Uint8Array,
  k: number,
  n: number,
  index: number,
  payload: Uint8Array
): Promise<Share> {
  const body = new Uint8Array(HEADER_LEN + payload.length);
  body.set(MAGIC, 0);
  body.set(setId, 4);
  body[12] = k;
  body[13] = n;
  body[14] = index;
  new DataView(body.buffer).setUint32(15, payload.length, false);
  body.set(payload, HEADER_LEN);
  const bytes = new Uint8Array(body.length + CHECKSUM_LEN);
  bytes.set(body, 0);
  bytes.set(await sha256(body), body.length);
  return { bytes, setId, k, n, index };
}

/** Returns the parsed share, or null if it is damaged (bad magic, size or checksum). */
export async function decodeShare(bytes: Uint8Array): Promise<ParsedShare | null> {
  if (bytes.length < HEADER_LEN + CHECKSUM_LEN + 1) return null;
  for (let i = 0; i < 4; i++) if (bytes[i] !== MAGIC[i]) return null;
  const length = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(15, false);
  if (bytes.length !== HEADER_LEN + length + CHECKSUM_LEN) return null;
  const body = bytes.subarray(0, HEADER_LEN + length);
  const sum = await sha256(body);
  const stored = bytes.subarray(HEADER_LEN + length);
  for (let i = 0; i < CHECKSUM_LEN; i++) if (sum[i] !== stored[i]) return null;
  return {
    setId: bytes.slice(4, 12),
    k: bytes[12],
    n: bytes[13],
    index: bytes[14],
    length,
    payload: bytes.slice(HEADER_LEN, HEADER_LEN + length),
  };
}
