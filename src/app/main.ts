import qrcode from "qrcode-generator";
import { seal, unseal } from "../seal/index";
import { split } from "../split/index";
import { Collector } from "../restore/collector";
import { encodeChunks, parseChunk, randomSetId, toHex } from "../page/chunks";
import { scanFile, scanVideoFrame } from "./scan";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const enc = new TextEncoder();
const SAMPLE = "FAKE wallet seed (not real): lantern copper velvet orbit anchor maple glacier rumor tonic bridge pencil wisdom";
const PER_SHEET = 12;
let lastChunks: string[] = [];

// ---------- tabs ----------
function tab(which: "make" | "restore") {
  $("make").hidden = which !== "make"; $("restore").hidden = which !== "restore";
  $("tab-make").classList.toggle("on", which === "make"); $("tab-restore").classList.toggle("on", which === "restore");
}
$("tab-make").onclick = () => tab("make");
$("tab-restore").onclick = () => tab("restore");

// ---------- make ----------
function qrSvg(text: string): string {
  const q = qrcode(0, "M"); q.addData(text, "Byte"); q.make();
  return q.createSvgTag({ cellSize: 3, margin: 2, scalable: true });
}
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]!));

interface PageDef { title: string; chunks: string[]; extra: string }
function renderSheets(pages: PageDef[]) {
  const out: string[] = [];
  for (const p of pages) {
    const sheets = Math.ceil(p.chunks.length / PER_SHEET);
    for (let s = 0; s < sheets; s++) {
      const part = p.chunks.slice(s * PER_SHEET, (s + 1) * PER_SHEET);
      out.push(`<section class="sheet"><h2>${esc(p.title)}: sheet ${s + 1} of ${sheets}</h2>
<div class="qrs">${part.map((c, i) => `<figure>${qrSvg(c)}<figcaption>${s * PER_SHEET + i + 1}/${p.chunks.length}</figcaption></figure>`).join("")}</div>
<div class="panel"><strong>How to read this page.</strong> This is an encrypted backup made with Vellum. The squares are QR codes, one piece each. Open Vellum in any browser (it works offline), choose "Restore a backup", and scan or photograph every sheet of this page. They can be in any order. You will need the passphrase. ${p.extra}</div></section>`);
    }
  }
  $("sheets").innerHTML = out.join("");
  $("print").hidden = false;
}

$("sample").onclick = () => { ($("secret") as HTMLTextAreaElement).value = SAMPLE; };
$("go").onclick = async () => {
  const msg = $("make-msg"); msg.className = "msg"; msg.textContent = "";
  try {
    const secret = ($("secret") as HTMLTextAreaElement).value;
    const pass = ($("pass") as HTMLInputElement).value;
    if (!secret) throw new Error("Enter a secret first (the fake sample is fine).");
    if (!pass) throw new Error("Choose a passphrase.");
    msg.textContent = "Sealing (this takes a moment on purpose)...";
    await new Promise((r) => setTimeout(r, 30));
    const envelope = await seal(enc.encode(secret), pass);
    lastChunks = [];
    const pages: PageDef[] = [];
    if (($("dosplit") as HTMLInputElement).checked) {
      const k = Number(($("k") as HTMLInputElement).value), n = Number(($("n") as HTMLInputElement).value);
      const shares = await split(envelope, k, n);
      for (const s of shares) {
        const chunks = encodeChunks(s.bytes, { setId: toHex(s.setId), kind: "s", k, n, index: s.index });
        lastChunks.push(...chunks);
        pages.push({ title: `Page ${s.index} of ${n} (any ${k} unlock it)`, chunks, extra: `You need any ${k} of the ${n} pages together.` });
      }
    } else {
      const chunks = encodeChunks(envelope, { setId: randomSetId(), kind: "e", k: 0, n: 0, index: 0 });
      lastChunks = chunks;
      const b64 = btoa(String.fromCharCode(...envelope));
      const extra = envelope.length <= 4096 ? `No app? Decrypt with OpenSSL: save the base64 below to a file, then run <code>base64 -d page.b64 | openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -md sha256</code> and ignore the first 40 bytes of output.<code>${b64}</code>` : "";
      pages.push({ title: "Backup page", chunks, extra });
    }
    renderSheets(pages);
    msg.className = "msg ok"; msg.textContent = `Done: ${pages.length} page${pages.length > 1 ? "s" : ""}, ${lastChunks.length} QR codes. Print them, or test restoring from this screen.`;
  } catch (e) { msg.className = "msg err"; msg.textContent = (e as Error).message; }
};
$("print").onclick = () => window.print();

// ---------- restore ----------
const col = { c: new Collector() };
const rmsg = $("restore-msg");
function note(t: string, cls = "") { rmsg.className = "msg " + cls; rmsg.textContent = t; }

async function refresh() {
  const st = col.c.status(); const need = col.c.needed();
  $("progress").innerHTML = st.map((g) => {
    const pct = Math.round((g.received / g.total) * 100);
    const name = g.kind === "e" ? "Backup page" : `Page ${g.index}`;
    return `<div class="grp">${name}: ${g.received} of ${g.total} pieces${g.complete ? (g.repaired ? " (complete, damaged pieces rebuilt)" : " (complete)") : ""}<div class="bar"><i style="width:${pct}%"></i></div></div>`;
  }).join("");
  if (need.mixed) { note("These pages are from different backups and cannot be combined.", "err"); return; }
  if (need.kind === "s") note(`${need.have} of ${need.need} pages complete.`);
  const envelope = await col.c.rebuild().catch((e) => { note((e as Error).message, "err"); return null; });
  $("unlock").hidden = !envelope;
  if (envelope) note("Everything needed is here. Enter the passphrase.", "ok");
}

function addTexts(texts: string[]) {
  let added = 0, dup = 0, bad = 0;
  for (const t of texts) { const r = col.c.add(t); if (r === "added") added++; else if (r === "duplicate") dup++; else bad++; }
  note(`${added} new, ${dup} already had, ${bad} unreadable.`, bad && !added ? "err" : "");
  return refresh();
}

$("files").onchange = async (e) => {
  const files = Array.from((e.target as HTMLInputElement).files ?? []);
  note("Reading images...");
  for (const f of files) await addTexts(await scanFile(f));
};
$("addpaste").onclick = () => addTexts(($("paste") as HTMLTextAreaElement).value.split(/\s+/).filter(Boolean));

let stream: MediaStream | null = null, timer = 0;
$("cam").onclick = async () => {
  const v = $("video") as HTMLVideoElement;
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; v.hidden = true; clearInterval(timer); return; }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
    v.srcObject = stream; v.hidden = false; await v.play();
    const cv = document.createElement("canvas");
    timer = window.setInterval(() => { if (v.videoWidth) { const t = scanVideoFrame(v, cv); if (t.length) addTexts(t); } }, 400);
  } catch { note("Camera not available. Upload photos or paste text instead.", "err"); }
};

$("demo").onclick = async () => {
  if (!lastChunks.length) { note("Make a backup first (tab 1), then come back and use this.", "err"); return; }
  // On every page, smudge one piece and lose another: the spare pieces should rebuild both.
  col.c = new Collector();
  const seen = new Map<string, number>();
  const kept: string[] = [];
  let damaged = 0;
  for (const t of lastChunks) {
    const c = parseChunk(t)!;
    const key = `${c.index}|${c.group}`;
    const n = (seen.get(key) ?? 0) + 1; seen.set(key, n);
    const budget = Math.min(2, c.parityCount);
    if (n === 2 && budget >= 1) { damaged++; kept.push(t.slice(0, 30) + "~" + t.slice(31)); } // smudged
    else if (n === 4 && budget >= 2) damaged++; // never scanned
    else kept.push(t);
  }
  await addTexts(kept);
  note(`Simulated a damaged print: ${damaged} pieces were smudged or missed, and the spare pieces rebuilt them. Enter the passphrase.`, "ok");
};

$("unlockbtn").onclick = async () => {
  try {
    const env = await col.c.rebuild();
    if (!env) throw new Error("Not all pieces are here yet.");
    note("Unlocking...");
    await new Promise((r) => setTimeout(r, 30));
    const secret = await unseal(env, ($("rpass") as HTMLInputElement).value);
    $("plain").textContent = new TextDecoder().decode(secret);
    $("plain").classList.remove("show");
    $("result").hidden = false; note("Unlocked. Tap reveal to see it.", "ok");
    setTimeout(wipe, 60_000);
  } catch (e) { note((e as { userMessage?: string }).userMessage ?? (e as Error).message, "err"); }
};
function wipe() { $("plain").textContent = ""; $("plain").classList.remove("show"); $("result").hidden = true; ($("rpass") as HTMLInputElement).value = ""; }
$("reveal").onclick = () => $("plain").classList.toggle("show");
$("wipe").onclick = wipe;
