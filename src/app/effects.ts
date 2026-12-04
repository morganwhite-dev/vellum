/** Small visual effects for the alley theme. All of them are skipped under prefers-reduced-motion. */

export const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Thin rain streaks. Pure CSS animation; nothing is created when motion is reduced. */
export function initRain(host: HTMLElement | null) {
  if (!host || reduced()) return;
  const count = window.innerWidth < 640 ? 22 : 44;
  let h = "";
  for (let i = 0; i < count; i++) {
    const left = Math.round(Math.random() * 130 - 10);
    const len = 40 + Math.round(Math.random() * 70);
    const dur = (0.9 + Math.random() * 0.9).toFixed(2);
    const delay = (-Math.random() * 2).toFixed(2);
    const op = (0.25 + Math.random() * 0.4).toFixed(2);
    h += `<i style="left:${left}%;--h:${len}px;--d:${dur}s;--dl:${delay}s;opacity:${op}"></i>`;
  }
  host.innerHTML = h;
}

/** Replace every non-space character with a block, so hidden text keeps its shape but not its content. */
export const mask = (text: string) => text.replace(/[^\s]/g, "▒");

const GLYPHS = "ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄ0123456789#%&@$<>/\\=+*";
const rnd = () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)];

/**
 * Decode effect: noise resolves left to right into the real text.
 * Returns a cancel function. With reduced motion the text appears at once.
 */
export function scramble(el: HTMLElement, text: string, ms: number, done?: () => void): () => void {
  if (reduced() || !text) { el.textContent = text; done?.(); return () => {}; }
  const start = performance.now();
  let stopped = false;
  const tick = () => {
    if (stopped) return;
    const p = Math.min(1, (performance.now() - start) / ms);
    const keep = Math.floor(text.length * p);
    let out = text.slice(0, keep);
    for (let i = keep; i < text.length; i++) out += /\s/.test(text[i]) ? text[i] : rnd();
    el.textContent = out;
    if (p < 1) window.setTimeout(tick, 40); else { el.textContent = text; done?.(); }
  };
  tick();
  return () => { stopped = true; };
}

/** Play a short glitch burst on an element (class "burst" drives the CSS). */
export function burst(el: HTMLElement, ms = 650) {
  if (reduced()) return;
  el.classList.remove("burst"); void el.offsetWidth; el.classList.add("burst");
  window.setTimeout(() => el.classList.remove("burst"), ms);
}
