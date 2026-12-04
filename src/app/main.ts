import qrcode from "qrcode-generator";
import { seal, unseal } from "../seal/index";
import { split } from "../split/index";
import { Collector } from "../restore/collector";
import { encodeChunks, parseChunk, randomSetId, toHex } from "../page/chunks";
import { scanFile, scanVideoFrame } from "./scan";
import { initMascots, miniLantern } from "./mascots";
import { initIcons, EYE, EYE_OFF } from "./icons";
import { initRain, mask, scramble } from "./effects";
import { makeWizard } from "./wizard";
import { suggestPassphrase } from "./words";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const enc = new TextEncoder();
const SAMPLE = "FAKE wallet seed (not real): lantern copper velvet orbit anchor maple glacier rumor tonic bridge pencil wisdom";
const PER_SHEET = 12;
let lastChunks: string[] = [];

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
initMascots(); initIcons(); initRain(document.getElementById("rain"));
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
/** Turn any engine error into one plain sentence (engine messages stay untouched). */
function friendly(e: unknown): string {
  const err = e as { name?: string; message?: string; userMessage?: string };
  switch (err.name) {
    case "NotEnoughPagesError": {
      const m = /need (\d+) pages.*only (\d+)/.exec(err.message ?? "");
      return m ? `You need ${m[1]} sheets to unlock this backup, and only ${m[2]} ${m[2] === "1" ? "is" : "are"} here. Add more sheets above.` : "Some sheets are still missing. Add more sheets above.";
    }
    case "MixedSetsError": return "These sheets come from different backups, so they cannot be used together.";
    case "DuplicateShareError": return "The same sheet was added twice. Add a different sheet.";
    case "DamagedPageError": return "One of the sheets is too damaged to read. Try a clearer photo of it.";
    case "NotASealedPageError": return "That does not look like a Vellum backup.";
    case "InvalidThresholdError": case "InvalidShareCountError": return "Check step 3: sheets needed must be 2 or more, and no more than sheets to print (9 at most).";
    case "RangeError": return "The secret is too long. Keep it under about 100,000 characters.";
  }
  return err.userMessage ?? err.message ?? "Something went wrong. Please try again.";
}
/** Restart a CSS animation that is keyed on a class. */
function replay(el: HTMLElement, cls: string) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }

// ---------- tabs ----------
function tab(which: "make" | "restore", focus = false) {
  $("make").hidden = which !== "make"; $("restore").hidden = which !== "restore";
  for (const id of ["make", "restore"] as const) {
    const t = $("tab-" + id); const on = id === which;
    t.classList.toggle("on", on); t.setAttribute("aria-selected", String(on)); t.tabIndex = on ? 0 : -1;
    if (on && focus) t.focus();
  }
}
$("tab-make").onclick = () => tab("make");
$("tab-restore").onclick = () => tab("restore");
document.querySelector(".tabs")!.addEventListener("keydown", (e) => {
  const k = (e as KeyboardEvent).key;
  if (k === "ArrowRight" || k === "ArrowLeft" || k === "Home" || k === "End") {
    e.preventDefault();
    tab(k === "ArrowLeft" || k === "Home" ? "make" : "restore", true);
  }
});

// ---------- small helpers for the form ----------
for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>("[data-toggle]"))) {
  b.onclick = () => {
    const input = $<HTMLInputElement>(b.dataset.toggle!);
    const show = input.type === "password";
    input.type = show ? "text" : "password"; b.innerHTML = show ? EYE_OFF : EYE;
    b.setAttribute("aria-label", show ? "Hide passphrase" : "Show passphrase"); b.setAttribute("aria-pressed", String(show));
  };
}

$("suggest").onclick = () => {
  const input = $<HTMLInputElement>("pass");
  input.value = suggestPassphrase(6);
  const eye = document.querySelector<HTMLButtonElement>('[data-toggle="pass"]')!;
  if (input.type === "password") eye.click();
  input.dispatchEvent(new Event("input", { bubbles: true }));
  $("suggest-note").textContent = "Write these words on paper now, in this order, and keep that paper somewhere other than your backup sheets.";
  input.focus();
};

// passphrase meter: a gentle length nudge, not a security guarantee
function inkWell() {
  const len = ($("pass") as HTMLInputElement).value.length;
  const [pct, cls, text] =
    len === 0 ? [0, "", "Longer is better."] :
    len < 8 ? [22, "", "Too short"] :
    len < 12 ? [50, "mid", "Getting there"] :
    len < 16 ? [76, "good", "Solid"] :
    [100, "great", "Strong"];
  const well = document.querySelector<HTMLElement>(".well")!;
  well.className = "well " + cls; $("pass-fill").style.width = pct + "%"; $("pass-meter-text").textContent = text;
}
$("pass").addEventListener("input", inkWell);

// live k-of-n diagram
function splitRead() {
  const on = ($("dosplit") as HTMLInputElement).checked;
  return { on, k: Number(($("k") as HTMLInputElement).value), n: Number(($("n") as HTMLInputElement).value) };
}
const CHECK = `<svg class="chk" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 13l6 6L21 5" fill="none" stroke="#0d0907" stroke-width="5" stroke-linecap="square" stroke-linejoin="miter"/></svg>`;
/** A little QR-looking block: three finder squares and some modules, plain black on white. */
const QRMINI = `<path d="M0 0h7v7H0zM1.2 1.2v4.6h4.6V1.2zM2.4 2.4h2.2v2.2H2.4zM12 0h7v7h-7zM13.2 1.2v4.6h4.6V1.2zM14.4 2.4h2.2v2.2h-2.2zM0 12h7v7H0zM1.2 13.2v4.6h4.6v-4.6zM2.4 14.4h2.2v2.2H2.4zM9 1h2v2H9zM9 5h2v2H9zM9 9h3v2H9zM13 9h2v3h-2zM17 9h2v2h-2zM9 13h2v3H9zM13 14h2v2h-2zM16 13h3v2h-3zM12 17h3v2h-3zM17 17h2v2h-2z" fill-rule="evenodd"/>`;
/** One printed sheet of paper (US Letter proportions): header bar, ink lines, a small QR block and its number. */
function sheetSvg(i: number): string {
  return `<svg class="sheetsvg" viewBox="0 0 85 110" aria-hidden="true" focusable="false"><rect x="1.5" y="1.5" width="82" height="107" fill="#fff" stroke="#0d0907" stroke-width="3"/><rect x="9" y="10" width="28" height="5" fill="#0d0907"/><text x="76" y="16" text-anchor="end" font-size="14" font-weight="900" font-family="Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif" fill="#0d0907">${i}</text><g fill="#0d0907"><rect x="9" y="24" width="67" height="3"/><rect x="9" y="31" width="58" height="3"/><rect x="9" y="38" width="63" height="3"/></g><g transform="translate(9 48) scale(2.2)" fill="#0d0907">${QRMINI}</g><g fill="#0d0907"><rect x="58" y="50" width="18" height="3"/><rect x="58" y="57" width="18" height="3"/><rect x="58" y="64" width="18" height="3"/><rect x="9" y="95" width="67" height="3"/><rect x="9" y="101" width="40" height="3"/></g></svg>`;
}
/** One sheet: white paper with a lime check when it is needed, a red spare tag when it can be lost. */
function pgItem(i: number, need: boolean): string {
  return need
    ? `<span class="pgi need"><span class="pg">${sheetSvg(i)}<span class="badge">${CHECK}</span></span><span class="tag">needed</span></span>`
    : `<span class="pgi spare"><span class="pg">${sheetSvg(i)}<span class="badge"><i class="kan">札</i></span></span><span class="tag">spare</span></span>`;
}
function renderSplit() {
  const { on, k, n } = splitRead(); const viz = $("splitviz"); const note = $("splitnote");
  $("splitopts").hidden = !on;
  viz.classList.toggle("single", !on);
  if (!on) {
    viz.innerHTML = pgItem(1, true);
    note.textContent = "One sheet holds everything. Simple, but if it is lost, so is the backup.";
    return;
  }
  const ok = Number.isInteger(k) && Number.isInteger(n) && k >= 2 && n <= 9 && k <= n;
  if (!ok) { viz.innerHTML = ""; note.textContent = "Sheets needed must be at least 2, and no more than sheets to print (9 at most)."; return; }
  let h = "";
  for (let i = 1; i <= n; i++) h += pgItem(i, i <= k);
  viz.innerHTML = h;
  note.textContent = n === k
    ? `Print ${n} sheets. You need all ${n} to unlock it, so losing even one ends it. Raise "sheets to print" to allow for a lost sheet.`
    : `Print ${n} sheets. Any ${k} of them unlock the backup, so you can lose ${n - k} (the spares) and still be fine.`;
}
for (const id of ["dosplit", "k", "n"]) $(id).addEventListener("input", renderSplit);

// themed steppers: buttons nudge the number, typing and arrow keys still work, k never goes above n
function bump(id: "k" | "n", dir: number) {
  const k = $<HTMLInputElement>("k"), n = $<HTMLInputElement>("n");
  const el = id === "k" ? k : n;
  const cur = Number(el.value); const base = Number.isInteger(cur) ? cur : Number(el.defaultValue);
  const lo = id === "n" ? Math.max(2, Number(k.value) || 2) : 2;
  const hi = id === "k" ? Math.min(9, Number(n.value) || 9) : 9;
  el.value = String(Math.min(hi, Math.max(lo, base + dir)));
  el.dispatchEvent(new Event("input", { bubbles: true }));
  stepLimits();
}
function stepLimits() {
  const k = Number(($("k") as HTMLInputElement).value);
  const n = Number(($("n") as HTMLInputElement).value);
  const set = (id: string, dir: number, off: boolean) => document.querySelector(`.stp[data-step="${id}"][data-dir="${dir}"]`)?.setAttribute("aria-disabled", String(off));
  set("k", -1, k <= 2); set("k", 1, k >= n || k >= 9);
  set("n", -1, n <= 2 || n <= k); set("n", 1, n >= 9);
}
for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>(".stp"))) {
  b.onclick = () => { if (b.getAttribute("aria-disabled") !== "true") bump(b.dataset.step as "k" | "n", Number(b.dataset.dir)); };
}
// leaving a field settles it into range, and pulls k down if it was typed above n
for (const id of ["k", "n"]) $(id).addEventListener("change", () => {
  const k = $<HTMLInputElement>("k"), n = $<HTMLInputElement>("n");
  const fix = (el: HTMLInputElement) => { const v = Number(el.value); el.value = String(Number.isInteger(v) ? Math.min(9, Math.max(2, v)) : Number(el.defaultValue)); };
  fix(k); fix(n);
  if (Number(k.value) > Number(n.value)) k.value = n.value;
  renderSplit();
});
for (const id of ["k", "n"]) $(id).addEventListener("input", stepLimits);
stepLimits();
renderSplit(); inkWell();

// ---------- the make flow as a wizard: Secret > Passphrase > Pages > Seal ----------
let sealed = false;
const makeSteps = Array.from(document.querySelectorAll<HTMLElement>("#make > .step"));
const mk = makeWizard($("make"), [
  { el: makeSteps[0], title: "Secret", next: "Next: passphrase", ok: () => ($("secret") as HTMLTextAreaElement).value.trim() !== "", focus: "secret" },
  { el: makeSteps[1], title: "Passphrase", next: "Next: sheets", ok: () => ($("pass") as HTMLInputElement).value !== "", focus: "pass" },
  { el: makeSteps[2], title: "Sheets", ok: () => sealed, focus: "dosplit" },
  { el: makeSteps[3], title: "Print", focus: "res-h" },
], "Steps for making a backup", (i) => { document.querySelector<HTMLElement>(".sealrow")!.hidden = i !== 2; if (i !== 2) $("seal-stage").hidden = true; });
// any edit after sealing makes the printed sheets stale, so the Print step closes until the next seal
for (const id of ["secret", "pass", "dosplit", "k", "n"]) $(id).addEventListener("input", () => { sealed = false; mk.update(); });
$("pass").addEventListener("keydown", (e) => {
  const ev = e as KeyboardEvent;
  if (ev.key === "Enter" && !ev.isComposing && ($("pass") as HTMLInputElement).value !== "") { ev.preventDefault(); mk.go(2); }
});
$("secret").addEventListener("keydown", (e) => {
  const ev = e as KeyboardEvent;
  if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey) && ($("secret") as HTMLTextAreaElement).value.trim() !== "") { ev.preventDefault(); mk.go(1); }
});


// ---------- make ----------
/** Each QR holds a link, so a normal phone camera opens Vellum and hands it the piece. */
const linkFor = (chunk: string) => `${location.origin}${location.pathname}#p=${chunk}`;
function qrSvg(text: string): string {
  const q = qrcode(0, "M"); q.addData(linkFor(text), "Byte"); q.make();
  return q.createSvgTag({ cellSize: 3, margin: 2, scalable: true });
}
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]!));

interface PageDef { title: string; chunks: string[]; extra: string }
/** Plain-text caption per piece: "Piece 3 of 6" for real pieces, "Spare 1 of 2" for spares. */
function captions(chunks: string[]): { label: string; spare: boolean }[] {
  const parsed = chunks.map((c) => parseChunk(c));
  const spares = parsed.filter((c) => c && c.shard >= c.dataCount).length;
  const pieces = chunks.length - spares;
  let pi = 0, si = 0;
  return parsed.map((c) => (c && c.shard >= c.dataCount)
    ? { label: `Spare ${++si} of ${spares}`, spare: true }
    : { label: `Piece ${++pi} of ${pieces}`, spare: false });
}
function renderSheets(pages: PageDef[]) {
  const out: string[] = [];
  let i = 0;
  for (const p of pages) {
    const sheets = Math.ceil(p.chunks.length / PER_SHEET);
    const caps = captions(p.chunks);
    for (let s = 0; s < sheets; s++) {
      const part = p.chunks.slice(s * PER_SHEET, (s + 1) * PER_SHEET);
      const head = sheets > 1 ? `${esc(p.title)} · sheet ${s + 1} of ${sheets}` : esc(p.title);
      out.push(`<div class="sheet-wrap" style="--i:${i++}"><section class="sheet"><h2>${head}</h2>
<p class="scanhint">Point your phone camera at each square and tap the link. It opens Vellum and adds that piece.${/^(localhost|127\.|192\.168\.|10\.)/.test(location.hostname) ? " (This copy was made on a local test address, so it will not open on another device.)" : ""}</p>
<div class="qrs">${part.map((c, j) => { const cap = caps[s * PER_SHEET + j]; return `<figure${cap.spare ? ' class="spare"' : ""}>${qrSvg(c)}<figcaption>${cap.label}</figcaption></figure>`; }).join("")}</div>
<div class="panel"><strong>How to read this sheet.</strong> This is an encrypted backup made with Vellum. Each square is one piece of the sheet. Point a phone camera at each square: it opens Vellum with that piece. Or open Vellum yourself, choose "Restore a backup", and scan or photograph every sheet of this sheet, in any order. You will need the passphrase. ${p.extra}</div></section></div>`);
    }
  }
  $("sheets").innerHTML = out.join("");
}

$("sample").onclick = () => { ($("secret") as HTMLTextAreaElement).value = SAMPLE; $("secret").dispatchEvent(new Event("input", { bubbles: true })); $("secret").focus(); };
const GO_TEXT = "Seal it and make my sheets";
let goTimer = 0;
/** Seal button states: "" idle, "slam" stamp down + working, "done" sealed. Pure styling, never blocks the work. */
function goState(state: "" | "slam" | "done") {
  const b = $("go"); window.clearTimeout(goTimer);
  b.classList.remove("slam", "done"); if (state) b.classList.add(state);
  $("go-label").textContent = state === "slam" ? "Sealing..." : state === "done" ? "Sealed!" : GO_TEXT;
  if (state === "done") goTimer = window.setTimeout(() => goState(""), 1800);
}
$("go").onclick = async () => {
  const msg = $("make-msg"); msg.className = "msg"; msg.textContent = "";
  const btn = $<HTMLButtonElement>("go"); const stage = $("seal-stage");
  goState("");
  try {
    const secret = ($("secret") as HTMLTextAreaElement).value;
    const pass = ($("pass") as HTMLInputElement).value;
    if (!secret) { mk.go(0); $("secret").focus(); throw new Error("Step 1 is empty. Write a secret first (the fake sample is fine)."); }
    if (!pass) { mk.go(1); $("pass").focus(); throw new Error("Step 2 is empty. Choose a passphrase first."); }
    const sp = splitRead();
    if (sp.on && !(Number.isInteger(sp.k) && Number.isInteger(sp.n) && sp.k >= 2 && sp.n <= 9 && sp.k <= sp.n)) {
      mk.go(2); $("k").focus(); throw new Error("Check step 3: sheets needed must be 2 or more, and no more than sheets to print (9 at most).");
    }
    btn.disabled = true; btn.setAttribute("aria-busy", "true"); goState("slam");
    sealed = false; mk.update(); $("sheets").innerHTML = ""; $("sealed-msg").textContent = "";
    stage.hidden = false; stage.className = "stage sealing";
    msg.textContent = "Sealing your sheets. This takes a moment on purpose...";
    if (!reduced()) stage.scrollIntoView({ block: "center", behavior: "smooth" });
    const t0 = performance.now();
    await sleep(30);
    const envelope = await seal(enc.encode(secret), pass);
    lastChunks = [];
    const pages: PageDef[] = [];
    if (sp.on) {
      const { k, n } = sp;
      const shares = await split(envelope, k, n);
      for (const s of shares) {
        const chunks = encodeChunks(s.bytes, { setId: toHex(s.setId), kind: "s", k, n, index: s.index });
        lastChunks.push(...chunks);
        pages.push({ title: `Sheet ${s.index} of ${n}`, chunks, extra: `This backup has ${n} sheets. Any ${k} of them together unlock it.` });
      }
    } else {
      const chunks = encodeChunks(envelope, { setId: randomSetId(), kind: "e", k: 0, n: 0, index: 0 });
      lastChunks = chunks;
      const b64 = btoa(String.fromCharCode(...envelope));
      const extra = envelope.length <= 4096 ? `No Vellum? A technical friend can decrypt it with OpenSSL: save the base64 below to a file, then run <code>base64 -d page.b64 | openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -md sha256</code> and ignore the first 40 bytes of output.<code>${b64}</code>` : "";
      pages.push({ title: "Your backup sheet", chunks, extra });
    }
    // let write, fold and flap-close finish (1.7s) so the wax seal lands last; the real work above never waits for this
    if (!reduced()) await sleep(Math.max(0, 1700 - (performance.now() - t0)));
    stage.className = "stage sealing sealed";
    goState("done");
    renderSheets(pages);
    const spareCount = lastChunks.filter((c) => { const k = parseChunk(c); return k && k.shard >= k.dataCount; }).length;
    msg.textContent = "";
    $("sealed-msg").className = "msg ok";
    $("sealed-msg").textContent = `Sealed. ${plural(pages.length, "sheet")} made, ${plural(lastChunks.length, "piece")} in all (${spareCount} of them spares). Print them, then choose "I have a printed backup to open" at the top to check they work.`;
    sealed = true; mk.update();
    // a short beat so the wax seal is seen landing, then the sheets card opens on its own
    await sleep(reduced() ? 0 : 900);
    if (mk.current === 2) mk.go(3);
  } catch (e) {
    stage.hidden = true; stage.className = "stage"; goState("");
    msg.className = "msg err"; msg.textContent = friendly(e);
  } finally { btn.disabled = false; btn.removeAttribute("aria-busy"); }
};
$("print").onclick = () => window.print();
$("edit-back").onclick = () => mk.go(2);

// "?" help: the explainer lives in a modal dialog (focus trap, Escape and backdrop click close it, focus returns to the button)
{
  const dlg = $<HTMLDialogElement>("explainer"), help = $("help");
  const sync = () => help.setAttribute("aria-expanded", String(dlg.open));
  help.onclick = () => { if (!dlg.open) dlg.showModal(); sync(); };
  $("help-close").onclick = () => dlg.close();
  dlg.addEventListener("close", () => { sync(); help.focus(); });
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
}

// ---------- restore ----------
const col = { c: new Collector() };
const rmsg = $("restore-msg");
function note(t: string, cls = "") { rmsg.className = "msg " + cls; rmsg.textContent = t; }

async function refresh() {
  const st = col.c.status();
  if (!st.length) {
    $("progress").innerHTML = `<p class="empty">${miniLantern(false)} Could not read anything yet. Try a sharper photo, or paste the text of a piece.</p>`;
    $("unlock").hidden = true; $("unlock-hint").hidden = false; rs.update();
    return;
  }
  const need = col.c.needed();
  $("progress").innerHTML = st.map((g) => {
    const pct = Math.round((g.received / g.total) * 100);
    const name = g.kind === "e" ? "Your sheet" : `Sheet ${g.index}`;
    const cells = Math.min(g.total, 48); const lit = Math.round((g.received / g.total) * cells);
    let seg = ""; for (let i = 0; i < cells; i++) seg += `<i${i < lit ? ` class="on" style="--i:${i}"` : ""}></i>`;
    return `<div class="grp${g.complete ? " done" : ""}"><div class="grp-top"><span class="gname">${miniLantern(g.complete)}${name}</span>${g.complete ? `<span class="badge">Complete</span>` : ""}</div><p class="grp-stat">${g.received} of ${g.total} pieces found${g.repaired ? " · damaged pieces rebuilt from spares" : ""}</p><div class="seg" role="progressbar" aria-label="${name}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}">${seg}</div></div>`;
  }).join("");
  if (need.mixed) { note("These sheets are from different backups and cannot be combined.", "err"); return; }
  if (need.kind === "s") note(`${need.have} of ${need.need} sheets complete so far.`);
  const envelope = await col.c.rebuild().catch((e) => { note(friendly(e), "err"); return null; });
  const wasReady = !$("unlock").hidden;
  $("unlock").hidden = !envelope; $("unlock-hint").hidden = !!envelope;
  if (envelope) note("All the sheets you need are here. Enter the passphrase to unlock.", "ok");
  rs.update();
  if (envelope && !wasReady && rs.current === 0) rs.go(1);
  camGuide();
}

const PIECE_RE = /VLP2(?:\.[A-Za-z0-9_-]+){12}/g;
const STORE = "vellum.pieces";
function saved(): string[] { try { return JSON.parse(localStorage.getItem(STORE) || "[]"); } catch { return []; } }
function save(list: string[]) { try { localStorage.setItem(STORE, JSON.stringify(list)); } catch { /* private mode: fine */ } }
function clearSaved() { try { localStorage.removeItem(STORE); } catch { /* ignore */ } }

function addTexts(texts: string[], persist = true) {
  let added = 0, dup = 0, bad = 0;
  const keep = persist ? saved() : [];
  for (const raw of texts) {
    const found = raw.match(PIECE_RE) ?? [raw];
    for (const t of found) {
      const r = col.c.add(t);
      if (r === "added") { added++; if (persist) keep.push(t); } else if (r === "duplicate") dup++; else bad++;
    }
  }
  if (persist && added) save(keep);
  note(`${plural(added, "new piece")} added. ${dup} already seen, ${bad} could not be read.`, bad && !added ? "err" : "");
  return refresh();
}

$("files").onchange = async (e) => {
  const input = e.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = "";
  note("Reading your photos...");
  for (const f of files) await addTexts(await scanFile(f));
};
$("addpaste").onclick = () => addTexts(($("paste") as HTMLTextAreaElement).value.split(/\s+/).filter(Boolean));

let stream: MediaStream | null = null, timer = 0;
function camGuide() {
  const el = $("camhint");
  if (!stream) { el.hidden = true; return; }
  el.hidden = false;
  const g = col.c.status()[0];
  el.textContent = g
    ? (g.complete ? "Got everything this sheet needs. Scroll down and enter the passphrase." : `Found ${g.received} of ${g.total} pieces. Keep the camera on the printed squares.`)
    : "Point the camera at the black-and-white squares on your printed sheet. Hold steady, and back off a little so several squares fit in view.";
}
$("cam").onclick = async () => {
  const v = $("video") as HTMLVideoElement; const cam = $("cam");
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; v.hidden = true; clearInterval(timer); cam.textContent = "Scan with camera"; camGuide(); return; }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
    v.srcObject = stream; v.hidden = false; await v.play(); cam.textContent = "Stop camera"; camGuide();
    const cv = document.createElement("canvas");
    timer = window.setInterval(() => { if (v.videoWidth) { const t = scanVideoFrame(v, cv); if (t.length) addTexts(t); } }, 400);
  } catch { note("The camera is not available. Upload photos or paste text instead.", "err"); cam.textContent = "Scan with camera"; camGuide(); }
};

// ---------- the restore flow as a wizard: Add pages > Unlock > Read ----------
const restoreSteps = Array.from(document.querySelectorAll<HTMLElement>("#restore > .step"));
const rs = makeWizard($("restore"), [
  { el: restoreSteps[0], title: "Add sheets", next: "Next: unlock", ok: () => !$("unlock").hidden, focus: "cam" },
  { el: restoreSteps[1], title: "Unlock", next: "Next: read it", ok: () => !$("result").hidden, focus: "rpass" },
  { el: restoreSteps[2], title: "Read", focus: "reveal" },
], "Steps for opening a backup", (i) => { if (i !== 0 && stream) $("cam").click(); });
$("rpass").addEventListener("keydown", (e) => {
  const ev = e as KeyboardEvent;
  if (ev.key === "Enter" && !ev.isComposing) { ev.preventDefault(); $("unlockbtn").click(); }
});

$("demo").onclick = async () => {
  if (!lastChunks.length) { note("Make a backup first (choose \"I have secrets to protect\" at the top), then come back and use this.", "err"); return; }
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
  await addTexts(kept, false);
  note(`Demo done: ${plural(damaged, "piece")} ${damaged === 1 ? "was" : "were"} smudged or lost, and Vellum rebuilt ${damaged === 1 ? "it" : "them"} from the spares. Enter the passphrase.`, "ok");
};

let wipeTimer = 0, countTimer = 0, cancelScramble = () => {};
/** The real text lives here, not in the page, until the user taps reveal. */
let secretText = "";
const WIPE_MS = 60_000;
function showMasked() {
  cancelScramble();
  const p = $("plain");
  p.textContent = mask(secretText); p.classList.remove("show"); p.removeAttribute("aria-busy");
  p.setAttribute("aria-label", "The secret (hidden until you reveal it)");
  $("reveal").textContent = "Tap to reveal"; $("reveal").setAttribute("aria-pressed", "false");
}
function startCountdown() {
  clearInterval(countTimer);
  const end = Date.now() + WIPE_MS; const label = $("burnsec");
  const tick = () => { label.textContent = `Wipes in ${Math.max(0, Math.ceil((end - Date.now()) / 1000))}s.`; };
  tick(); countTimer = window.setInterval(tick, 1000);
}
$("unlockbtn").onclick = async () => {
  const btn = $<HTMLButtonElement>("unlockbtn");
  try {
    const env = await col.c.rebuild();
    if (!env) throw new Error("Not all the sheets you need are here yet.");
    btn.disabled = true;
    note("Unlocking...");
    await new Promise((r) => setTimeout(r, 30));
    const secret = await unseal(env, ($("rpass") as HTMLInputElement).value);
    secretText = new TextDecoder().decode(secret);
    showMasked();
    $("result").hidden = false; $("result-empty").hidden = true;
    replay($("result"), "rise"); replay($("burnbar"), "go"); replay($("burnflame"), "go");
    note("Unlocked. The sheet has risen. Tap reveal to read it.", "ok");
    clearTimeout(wipeTimer); wipeTimer = window.setTimeout(wipe, WIPE_MS); startCountdown();
    rs.go(2);
  } catch (e) { note(friendly(e), "err"); }
  finally { btn.disabled = false; }
};
function wipe() {
  clearSaved();
  clearTimeout(wipeTimer); clearInterval(countTimer); cancelScramble();
  secretText = "";
  $("plain").textContent = ""; $("plain").classList.remove("show");
  $("result").hidden = true; $("result").classList.remove("rise"); $("burnbar").classList.remove("go"); $("burnflame").classList.remove("go"); $("result-empty").hidden = false;
  ($("rpass") as HTMLInputElement).value = "";
  // Done reading: reset the whole restore flow and go back to the first step.
  col.c = new Collector(); $("progress").innerHTML = ""; $("unlock").hidden = true; $("unlock-hint").hidden = false;
  rs.update(); rs.go(0, false);
}
$("reveal").onclick = () => {
  const p = $("plain");
  if (p.classList.contains("show")) { showMasked(); return; }
  p.classList.add("show"); p.setAttribute("aria-busy", "true");
  $("reveal").textContent = "Hide again"; $("reveal").setAttribute("aria-pressed", "true");
  cancelScramble();
  cancelScramble = scramble(p, secretText, 900, () => { p.removeAttribute("aria-busy"); p.removeAttribute("aria-label"); });
};
// ---------- links from a phone camera ----------
function takeHash() {
  const m = /^#p=(.+)$/.exec(location.hash);
  if (!m) return;
  history.replaceState(null, "", location.pathname + location.search);
  tab("restore");
  void addTexts([m[1]]).then(() => {
    const g = col.c.status()[0];
    if ($("unlock").hidden) {
      rs.go(0, false);
      note(g ? `Got it: ${g.received} of ${g.total} pieces. Tap "Scan with camera" below and sweep it across the rest of the squares, or scan them one by one with your phone camera.` : "Piece added.");
      const cam = $("cam");
      $("progress").scrollIntoView({ block: "center", behavior: reduced() ? "auto" : "smooth" });
      cam.classList.remove("nudge"); void cam.offsetWidth; cam.classList.add("nudge");
    } else {
      rs.go(1);
      $("rpass").scrollIntoView({ block: "center", behavior: reduced() ? "auto" : "smooth" });
      ($("rpass") as HTMLInputElement).focus({ preventScroll: true });
    }
  });
}
window.addEventListener("hashchange", takeHash);
{
  const old = saved();
  if (old.length) { tab("restore"); for (const t of old) col.c.add(t); void refresh(); }
  takeHash();
}
$("startover").onclick = () => { clearSaved(); col.c = new Collector(); $("progress").innerHTML = ""; $("unlock").hidden = true; $("unlock-hint").hidden = false; note("Cleared. Add your pieces again."); rs.go(0, false); };
$("wipe").onclick = () => { clearSaved(); wipe(); note("Wiped. The secret is gone from the screen. Add sheets again to restore another backup."); };
