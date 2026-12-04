/**
 * Step-by-step wizard: one `.step` card at a time, a tappable progress strip on top, Back / Next at the bottom.
 * Purely presentational: the app logic stays in main.ts and only tells the wizard when a step is "ok".
 */
import { reduced } from "./effects";

export interface WStep {
  el: HTMLElement;
  /** Short label for the progress strip. */
  title: string;
  /** Label for the Next button. Leave out when the step has its own final action. */
  next?: string;
  /** True when the user may leave this step forward. Default: always. */
  ok?: () => boolean;
  /** Element id to focus when the step opens. */
  focus?: string;
}

export interface Wizard {
  go(i: number, user?: boolean): void;
  update(): void;
  readonly current: number;
}

export function makeWizard(host: HTMLElement, steps: WStep[], label: string, onShow?: (i: number) => void): Wizard {
  let cur = 0;
  const bar = document.createElement("nav");
  bar.className = "wizbar"; bar.setAttribute("aria-label", label); bar.style.setProperty("--n", String(steps.length));
  const tabs = steps.map((s, i) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "wz";
    b.innerHTML = `<span class="wz-n" aria-hidden="true">${i + 1}</span><span class="wz-t">${s.title}</span>`;
    b.onclick = () => { if (reachable(i)) go(i); };
    bar.appendChild(b);
    return b;
  });
  host.prepend(bar);

  const nexts: (HTMLButtonElement | null)[] = steps.map((s, i) => {
    const nav = document.createElement("div"); nav.className = "wiznav";
    if (i > 0) {
      const back = document.createElement("button");
      back.type = "button"; back.className = "ghost wiz-back"; back.textContent = "Back";
      back.onclick = () => go(i - 1);
      nav.appendChild(back);
    }
    let next: HTMLButtonElement | null = null;
    if (s.next) {
      next = document.createElement("button");
      next.type = "button"; next.className = "primary wiz-next"; next.textContent = s.next;
      next.onclick = () => { if (ok(i)) go(i + 1); };
      nav.appendChild(next);
    }
    if (nav.childElementCount) s.el.appendChild(nav);
    return next;
  });

  const ok = (i: number) => steps[i].ok?.() ?? true;
  function reachable(i: number) {
    if (i <= cur) return true;
    for (let j = cur; j < i; j++) if (!ok(j)) return false;
    return true;
  }
  function update() {
    steps.forEach((s, i) => { s.el.hidden = i !== cur; });
    tabs.forEach((b, i) => {
      b.classList.toggle("done", i < cur);
      b.classList.toggle("off", !reachable(i));
      b.setAttribute("aria-disabled", String(!reachable(i)));
      if (i === cur) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
    });
    nexts.forEach((n, i) => { if (n) n.disabled = !ok(i); });
  }
  function go(i: number, user = true) {
    cur = Math.max(0, Math.min(steps.length - 1, i));
    update(); onShow?.(cur);
    if (user) {
      if (bar.getBoundingClientRect().top < 0) bar.scrollIntoView({ block: "start", behavior: reduced() ? "auto" : "smooth" });
      const f = steps[cur].focus && document.getElementById(steps[cur].focus!);
      if (f) (f as HTMLElement).focus({ preventScroll: true });
    }
  }
  go(0, false);
  return { go, update, get current() { return cur; } };
}
