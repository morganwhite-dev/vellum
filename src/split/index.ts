import { combineBytes, splitBytes } from "./shamir";
import { decodeShare, encodeShare, type ParsedShare, type Share } from "./format";
import {
  DamagedPageError,
  DuplicateShareError,
  InvalidShareCountError,
  InvalidThresholdError,
  MixedSetsError,
  NotASealedPageError,
  NotEnoughPagesError,
} from "./errors";

export * from "./errors";
export type { Share } from "./format";

const MIN_ENVELOPE = 16;
const MAX_ENVELOPE = 100_064;

export async function split(envelope: Uint8Array, thresholdK: number, shareCountN: number): Promise<Share[]> {
  if (!Number.isInteger(thresholdK) || thresholdK < 2 || thresholdK > 255) throw new InvalidThresholdError();
  if (!Number.isInteger(shareCountN) || shareCountN < thresholdK || shareCountN > 255)
    throw new InvalidShareCountError();
  if (envelope.length < MIN_ENVELOPE || envelope.length > MAX_ENVELOPE) throw new NotASealedPageError();

  const setId = crypto.getRandomValues(new Uint8Array(8));
  const payloads = splitBytes(envelope, thresholdK, shareCountN);
  return Promise.all(payloads.map((p, i) => encodeShare(setId, thresholdK, shareCountN, i + 1, p)));
}

export interface CombineResult {
  envelope: Uint8Array;
  /** 1-based positions (as provided) of pages skipped because they looked damaged. */
  skipped: number[];
}

export async function combineWithReport(shares: Uint8Array[]): Promise<CombineResult> {
  // (1) checksums: skip damaged pages and report them.
  const valid: ParsedShare[] = [];
  const skipped: number[] = [];
  for (let i = 0; i < shares.length; i++) {
    const parsed = await decodeShare(shares[i]);
    if (parsed) valid.push(parsed);
    else skipped.push(i + 1);
  }
  if (valid.length === 0) {
    if (skipped.length > 0) throw new DamagedPageError();
    throw new NotEnoughPagesError(2, 0);
  }
  // (2) same Set_Id
  const first = valid[0];
  for (const v of valid) {
    if (v.setId.some((b, i) => b !== first.setId[i])) throw new MixedSetsError();
  }
  // (3) no duplicate index
  const seen = new Set<number>();
  for (const v of valid) {
    if (seen.has(v.index)) throw new DuplicateShareError();
    seen.add(v.index);
  }
  // (4) header consistency
  for (const v of valid) {
    if (v.k !== first.k || v.n !== first.n || v.length !== first.length) throw new MixedSetsError();
    if (v.k < 2 || v.k > v.n || v.index < 1 || v.index > v.n) throw new MixedSetsError();
  }
  // (5) enough valid pages
  if (valid.length < first.k) {
    if (skipped.length > 0) throw new DamagedPageError();
    throw new NotEnoughPagesError(first.k, valid.length);
  }
  const envelope = combineBytes(valid.slice(0, first.k));
  return { envelope, skipped };
}

export async function combine(shares: Uint8Array[]): Promise<Uint8Array> {
  return (await combineWithReport(shares)).envelope;
}
