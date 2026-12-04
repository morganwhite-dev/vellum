import { combineWithReport } from "../split/index";
import { CHUNK_BYTES, parseChunk, type Chunk } from "../page/chunks";
import { recoverData } from "../page/parity";

export type AddResult = "added" | "duplicate" | "damaged";
export interface GroupStatus {
  key: string;
  kind: "e" | "s";
  setId: string;
  index: number;
  /** distinct pieces received for this page (capped at what is needed) */
  received: number;
  /** pieces needed to rebuild this page */
  total: number;
  /** spare (parity) pieces available in total */
  spare: number;
  complete: boolean;
  /** true when at least one original piece is missing and will be rebuilt from spares */
  repaired: boolean;
}

interface Grp { meta: Chunk; shards: Map<number, Uint8Array> }

/** Collects chunks in any order (duplicates are fine) and rebuilds the envelope when enough arrive. */
export class Collector {
  // key: setId|kind|index|group
  private groups = new Map<string, Grp>();

  add(text: string): AddResult {
    const c = parseChunk(text);
    if (!c) return "damaged";
    const key = `${c.setId}|${c.kind}|${c.index}|${c.group}`;
    let g = this.groups.get(key);
    if (!g) this.groups.set(key, (g = { meta: c, shards: new Map() }));
    if (g.shards.has(c.shard)) return "duplicate";
    g.shards.set(c.shard, c.data);
    return "added";
  }

  /** one entry per page (a page may hold several groups when it is large) */
  status(): GroupStatus[] {
    const pages = new Map<string, Grp[]>();
    for (const [key, g] of this.groups) {
      const pk = key.split("|").slice(0, 3).join("|");
      pages.set(pk, [...(pages.get(pk) ?? []), g]);
    }
    return [...pages.entries()].map(([key, gs]) => {
      const m = gs[0].meta;
      const total = gs.reduce((n, g) => n + g.meta.dataCount, 0);
      const received = gs.reduce((n, g) => n + Math.min(g.shards.size, g.meta.dataCount), 0);
      const complete = gs.length > 0 && gs.every((g) => g.shards.size >= g.meta.dataCount);
      const repaired = complete && gs.some((g) => [...Array(g.meta.dataCount).keys()].some((i) => !g.shards.has(i)));
      return { key, kind: m.kind, setId: m.setId, index: m.index, received, total, spare: gs.reduce((n, g) => n + g.meta.parityCount, 0), complete, repaired };
    }).sort((a, b) => a.index - b.index);
  }

  /** How many pages are needed and how many are complete. */
  needed(): { kind: "e" | "s" | null; need: number; have: number; mixed: boolean } {
    const st = this.status();
    if (st.length === 0) return { kind: null, need: 0, have: 0, mixed: false };
    const any = [...this.groups.values()][0].meta;
    return {
      kind: any.kind,
      need: any.kind === "e" ? 1 : any.k,
      have: st.filter((s) => s.complete).length,
      mixed: new Set(st.map((s) => s.setId)).size > 1,
    };
  }

  private pageBytes(pageKey: string): Uint8Array | null {
    const gs = [...this.groups.entries()].filter(([k]) => k.startsWith(pageKey + "|")).map(([, g]) => g)
      .sort((a, b) => a.meta.group - b.meta.group);
    const parts: Uint8Array[] = [];
    for (const g of gs) {
      const data = recoverData(g.meta.dataCount, g.shards);
      if (!data) return null;
      const joined = new Uint8Array(data.length * CHUNK_BYTES);
      data.forEach((d, i) => joined.set(d, i * CHUNK_BYTES));
      parts.push(joined.subarray(0, g.meta.dataLen));
    }
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }

  /** Returns the Ciphertext_Envelope once enough complete pages exist, otherwise null. */
  async rebuild(): Promise<Uint8Array | null> {
    const n = this.needed();
    if (n.kind === null || n.mixed || n.have < n.need) return null;
    const done = this.status().filter((s) => s.complete);
    const pages = done.map((s) => this.pageBytes(s.key)).filter((p): p is Uint8Array => p !== null);
    if (pages.length < n.need) return null;
    if (n.kind === "e") return pages[0];
    return (await combineWithReport(pages)).envelope;
  }
}
