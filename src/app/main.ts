import qrcode from "qrcode-generator";
import { seal, unseal } from "../seal/index";
import { split } from "../split/index";
import { Collector } from "../restore/collector";
import { encodeChunks, parseChunk, randomSetId, toHex } from "../page/chunks";
import { scanFile, scanVideoFrame } from "./scan";
import { initMascots, miniLantern } from "./mascots";
import { burst, initRain, mask, scramble } from "./effects";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const enc = new TextEncoder();
const SAMPLE = "FAKE wallet seed (not real): lantern copper velvet orbit anchor maple glacier rumor tonic bridge pencil wisdom";
const PER_SHEET = 12;
let lastChunks: string[] = [];

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
initMascots(); initRain(document.getElementById("rain"));
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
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
    input.type = show ? "text" : "password"; b.textContent = show ? "Hide" : "Show"; b.setAttribute("aria-pressed", String(show));
  };
}

// passphrase meter: a gentle length nudge, not a security guarantee
function inkWell() {
  const len = ($("pass") as HTMLInputElement).value.length;
  const [pct, cls, text] =
    len === 0 ? [0, "", "Longer is better. A few random words beats one clever word."] :
    len < 8 ? [22, "", "Weak signal. Add a few more words or characters."] :
    len < 12 ? [50, "mid", "Getting there. Length matters most."] :
    len < 16 ? [76, "good", "Solid. This would take a determined villain."] :
    [100, "great", "Strong. Remember it, since nobody else can."];
  const well = document.querySelector<HTMLElement>(".well")!;
  well.className = "well " + cls; $("pass-fill").style.width = pct + "%"; $("pass-meter-text").textContent = text;
}
$("pass").addEventListener("input", inkWell);

// live k-of-n diagram
function splitRead() {
  const on = ($("dosplit") as HTMLInputElement).checked;
  return { on, k: Number(($("k") as HTMLInputElement).value), n: Number(($("n") as HTMLInputElement).value) };
}
function renderSplit() {
  const { on, k, n } = splitRead(); const viz = $("splitviz"); const note = $("splitnote");
  $("splitopts").hidden = !on;
  viz.classList.toggle("single", !on);
  if (!on) {
    viz.innerHTML = `<span class="pg lit">1</span>`;
    note.textContent = "One page holds everything. Simple, but if it is lost, so is the backup.";
    return;
  }
  const ok = Number.isInteger(k) && Number.isInteger(n) && k >= 2 && n <= 9 && k <= n;
  if (!ok) { viz.innerHTML = ""; note.textContent = "Pages needed must be at least 2, and can not be more than pages made (9 at most)."; return; }
  let h = "";
  for (let i = 1; i <= n; i++) h += `<span class="pg ${i <= k ? "lit" : "lost"}">${i}</span>`;
  viz.innerHTML = h;
  note.textContent = n === k
    ? `All ${n} pages are needed, so losing even one ends it. Make a spare page if you can.`
    : `Any ${k} of the ${n} pages unlock it. You can lose ${n - k} (the faded ones) and still be fine.`;
}
for (const id of ["dosplit", "k", "n"]) $(id).addEventListener("input", renderSplit);
renderSplit(); inkWell();

// ---------- make ----------
function qrSvg(text: string): string {
  const q = qrcode(0, "M"); q.addData(text, "Byte"); q.make();
  return q.createSvgTag({ cellSize: 3, margin: 2, scalable: true });
}
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]!));

interface PageDef { title: string; chunks: string[]; extra: string }
function renderSheets(pages: PageDef[]) {
  const out: string[] = [];
  let i = 0;
  for (const p of pages) {
    const sheets = Math.ceil(p.chunks.length / PER_SHEET);
    for (let s = 0; s < sheets; s++) {
      const part = p.chunks.slice(s * PER_SHEET, (s + 1) * PER_SHEET);
      out.push(`<div class="sheet-wrap" style="--i:${i++}"><section class="sheet"><h2>${esc(p.title)}: sheet ${s + 1} of ${sheets}</h2>
<div class="qrs">${part.map((c, j) => `<figure>${qrSvg(c)}<figcaption>${s * PER_SHEET + j + 1}/${p.chunks.length}</figcaption></figure>`).join("")}</div>
<div class="panel"><strong>How to read this page.</strong> This is an encrypted backup made with Vellum. The squares are QR codes, one piece each. Open Vellum in any browser (it works offline), choose "Restore a backup", and scan or photograph every sheet of this page. They can be in any order. You will need the passphrase. ${p.extra}</div></section></div>`);
    }
  }
  $("sheets").innerHTML = out.join("");
  $("sheets-title").hidden = false; $("make-actions").hidden = false; $("print").hidden = false;
}

$("sample").onclick = () => { ($("secret") as HTMLTextAreaElement).value = SAMPLE; $("secret").focus(); };
$("go").onclick = async () => {
  const msg = $("make-msg"); msg.className = "msg"; msg.textContent = "";
  const btn = $<HTMLButtonElement>("go"); const stage = $("seal-stage");
  try {
    const secret = ($("secret") as HTMLTextAreaElement).value;
    const pass = ($("pass") as HTMLInputElement).value;
    if (!secret) { $("secret").focus(); throw new Error("Step 1 is empty. Write a secret first (the fake sample is fine)."); }
    if (!pass) { $("pass").focus(); throw new Error("Step 2 is empty. Choose a passphrase to lock it."); }
    const sp = splitRead();
    if (sp.on && !(Number.isInteger(sp.k) && Number.isInteger(sp.n) && sp.k >= 2 && sp.n <= 9 && sp.k <= sp.n)) {
      $("k").focus(); throw new Error("Check step 3: pages needed must be 2 or more, and no more than pages made (9 at most).");
    }
    btn.disabled = true; btn.setAttribute("aria-busy", "true");
    $("sheets").innerHTML = ""; $("sheets-title").hidden = true; $("make-actions").hidden = true;
    stage.hidden = false; stage.className = "stage sealing";
    msg.textContent = "Writing the charm. Sealing takes a moment on purpose...";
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
        pages.push({ title: `Page ${s.index} of ${n} (any ${k} unlock it)`, chunks, extra: `You need any ${k} of the ${n} pages together.` });
      }
    } else {
      const chunks = encodeChunks(envelope, { setId: randomSetId(), kind: "e", k: 0, n: 0, index: 0 });
      lastChunks = chunks;
      const b64 = btoa(String.fromCharCode(...envelope));
      const extra = envelope.length <= 4096 ? `No app? Decrypt with OpenSSL: save the base64 below to a file, then run <code>base64 -d page.b64 | openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -md sha256</code> and ignore the first 40 bytes of output.<code>${b64}</code>` : "";
      pages.push({ title: "Backup page", chunks, extra });
    }
    // let the writing finish, so the stamp lands after it
    if (!reduced()) await sleep(Math.max(0, 1200 - (performance.now() - t0)));
    stage.className = "stage sealed";
    burst(stage);
    renderSheets(pages);
    msg.className = "msg ok";
    msg.textContent = `Sealed. ${pages.length} page${pages.length > 1 ? "s" : ""}, ${lastChunks.length} QR codes. Print them, or test restoring from tab 2.`;
  } catch (e) {
    stage.hidden = true; stage.className = "stage";
    msg.className = "msg err"; msg.textContent = (e as Error).message;
  } finally { btn.disabled = false; btn.removeAttribute("aria-busy"); }
};
$("print").onclick = () => window.print();

// ---------- restore ----------
const col = { c: new Collector() };
const rmsg = $("restore-msg");
function note(t: string, cls = "") { rmsg.className = "msg " + cls; rmsg.textContent = t; }

async function refresh() {
  const st = col.c.status();
  if (!st.length) {
    $("progress").innerHTML = `<p class="empty">${miniLantern(false)} Nothing readable yet. Try another photo, or paste the text of a piece.</p>`;
    $("unlock").hidden = true; $("unlock-hint").hidden = false;
    return;
  }
  const need = col.c.needed();
  $("progress").innerHTML = st.map((g) => {
    const pct = Math.round((g.received / g.total) * 100);
    const name = g.kind === "e" ? "Backup page" : `Page ${g.index}`;
    const cells = Math.min(g.total, 48); const lit = Math.round((g.received / g.total) * cells);
    let seg = ""; for (let i = 0; i < cells; i++) seg += `<i${i < lit ? ` class="on" style="--i:${i}"` : ""}></i>`;
    return `<div class="grp${g.complete ? " done" : ""}"><div class="grp-top"><span class="gname">${miniLantern(g.complete)}${name}</span><small>${g.received} of ${g.total} pieces${g.repaired ? " · damaged pieces rebuilt" : ""}</small></div><div class="seg" role="progressbar" aria-label="${name}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}">${seg}</div></div>`;
  }).join("");
  if (need.mixed) { note("These pages are from different backups and cannot be combined.", "err"); return; }
  if (need.kind === "s") note(`${need.have} of ${need.need} pages complete.`);
  const envelope = await col.c.rebuild().catch((e) => { note((e as Error).message, "err"); return null; });
  $("unlock").hidden = !envelope; $("unlock-hint").hidden = !!envelope;
  if (envelope) note("Everything needed is here. Enter the passphrase.", "ok");
}

function addTexts(texts: string[]) {
  let added = 0, dup = 0, bad = 0;
  for (const t of texts) { const r = col.c.add(t); if (r === "added") added++; else if (r === "duplicate") dup++; else bad++; }
  note(`${added} new, ${dup} already had, ${bad} unreadable.`, bad && !added ? "err" : "");
  return refresh();
}

$("files").onchange = async (e) => {
  const input = e.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = "";
  note("Reading images...");
  for (const f of files) await addTexts(await scanFile(f));
};
$("addpaste").onclick = () => addTexts(($("paste") as HTMLTextAreaElement).value.split(/\s+/).filter(Boolean));

let stream: MediaStream | null = null, timer = 0;
$("cam").onclick = async () => {
  const v = $("video") as HTMLVideoElement; const cam = $("cam");
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; v.hidden = true; clearInterval(timer); cam.textContent = "Scan with camera"; return; }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
    v.srcObject = stream; v.hidden = false; await v.play(); cam.textContent = "Stop camera";
    const cv = document.createElement("canvas");
    timer = window.setInterval(() => { if (v.videoWidth) { const t = scanVideoFrame(v, cv); if (t.length) addTexts(t); } }, 400);
  } catch { note("Camera not available. Upload photos or paste text instead.", "err"); cam.textContent = "Scan with camera"; }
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
    if (!env) throw new Error("Not all pieces are here yet.");
    btn.disabled = true;
    note("Breaking the seal...");
    await new Promise((r) => setTimeout(r, 30));
    const secret = await unseal(env, ($("rpass") as HTMLInputElement).value);
    secretText = new TextDecoder().decode(secret);
    showMasked();
    $("result").hidden = false; $("result-empty").hidden = true;
    replay($("result"), "rise"); replay($("burnbar"), "go");
    note("Unlocked. The page has risen. Tap reveal to read it.", "ok");
    clearTimeout(wipeTimer); wipeTimer = window.setTimeout(wipe, WIPE_MS); startCountdown();
    $("result").scrollIntoView({ block: "nearest", behavior: reduced() ? "auto" : "smooth" });
  } catch (e) { note((e as { userMessage?: string }).userMessage ?? (e as Error).message, "err"); }
  finally { btn.disabled = false; }
};
function wipe() {
  clearTimeout(wipeTimer); clearInterval(countTimer); cancelScramble();
  secretText = "";
  $("plain").textContent = ""; $("plain").classList.remove("show");
  $("result").hidden = true; $("result").classList.remove("rise"); $("burnbar").classList.remove("go"); $("result-empty").hidden = false;
  ($("rpass") as HTMLInputElement).value = "";
}
$("reveal").onclick = () => {
  const p = $("plain");
  if (p.classList.contains("show")) { showMasked(); return; }
  p.classList.add("show"); p.setAttribute("aria-busy", "true");
  $("reveal").textContent = "Hide again"; $("reveal").setAttribute("aria-pressed", "true");
  cancelScramble();
  cancelScramble = scramble(p, secretText, 900, () => { p.removeAttribute("aria-busy"); p.removeAttribute("aria-label"); });
};
$("wipe").onclick = () => { wipe(); note("Wiped. The page is gone from the screen."); };
