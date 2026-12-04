import { combineWithReport } from "../split/index";
import { parseChunk, type Chunk } from "../page/chunks";

export type AddResult = "added" | "duplicate" | "damaged";
export interface GroupStatus {
  key: string;
  kind: "e" | "s";
  setId: string;
  index: number;
  received: number;
  total: number;
  complete: boolean;
}

/** Collects chunks in any order (duplicates are fine) and rebuilds the envelope when enough arrive. */
export class Collector {
  private groups = new Map<string, { meta: Chunk; parts: Map<number, Uint8Array> }>();

  add(text: string): AddResult {
    const c = parseChunk(text);
    if (!c) return "damaged";
    const key = `${c.setId}|${c.kind}|${c.index}`;
    let g = this.groups.get(key);
    if (!g) this.groups.set(key, (g = { meta: c, parts: new Map() }));
    if (g.parts.has(c.chunk)) return "duplicate";
    g.parts.set(c.chunk, c.data);
    return "added";
  }

  status(): GroupStatus[] {
    return [...this.groups.entries()].map(([key, g]) => ({
      key, kind: g.meta.kind, setId: g.meta.setId, index: g.meta.index,
      received: g.parts.size, total: g.meta.total, complete: g.parts.size === g.meta.total,
    })).sort((a, b) => a.index - b.index);
  }

  /** How many shares are needed and how many are complete (for split backups). */
  needed(): { kind: "e" | "s" | null; need: number; have: number; mixed: boolean } {
    const gs = [...this.groups.values()];
    if (gs.length === 0) return { kind: null, need: 0, have: 0, mixed: false };
    const mixed = new Set(gs.map((g) => g.meta.setId)).size > 1;
    const kind = gs[0].meta.kind;
    const have = gs.filter((g) => g.parts.size === g.meta.total).length;
    return { kind, need: kind === "e" ? 1 : gs[0].meta.k, have, mixed };
  }

  private bytesOf(g: { meta: Chunk; parts: Map<number, Uint8Array> }): Uint8Array {
    const list = Array.from({ length: g.meta.total }, (_, i) => g.parts.get(i)!);
    const out = new Uint8Array(list.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of list) { out.set(p, o); o += p.length; }
    return out;
  }

  /** Returns the Ciphertext_Envelope once enough complete pages exist, otherwise null. */
  async rebuild(): Promise<Uint8Array | null> {
    const n = this.needed();
    if (n.kind === null || n.mixed || n.have < n.need) return null;
    const done = [...this.groups.values()].filter((g) => g.parts.size === g.meta.total);
    if (n.kind === "e") return this.bytesOf(done[0]);
    return (await combineWithReport(done.map((g) => this.bytesOf(g)))).envelope;
  }
}
