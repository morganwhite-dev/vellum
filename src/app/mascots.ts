/**
 * Flat, hard-edged mascot art for the alley theme. Inline SVG strings, no external assets.
 * Palette is deliberately tiny: ink, paper, pumpkin, vermilion, ghost-lime.
 */
export const INK = "#0d0907";
export const PAPER = "#f3e9d2";
export const PUMPKIN = "#ff6a00";
export const VERM = "#c8102e";
export const LIME = "#c6ff3d";
const DIM = "#6e5f50";

const open = (vb: string, cls: string) =>
  `<svg class="${cls}" viewBox="${vb}" aria-hidden="true" focusable="false" stroke-linejoin="round" stroke-linecap="round">`;

/** Jack-o'-lantern lit from inside by ghost-fire. */
export function jack(): string {
  return `${open("0 0 100 96", "art art-jack")}
<path d="M47 20c0-9 5-14 14-15l-2 9c-4 1-5 4-5 9z" fill="${LIME}" stroke="${INK}" stroke-width="3.5"/>
<ellipse cx="29" cy="57" rx="24" ry="31" fill="${PUMPKIN}" stroke="${INK}" stroke-width="3.5"/>
<ellipse cx="71" cy="57" rx="24" ry="31" fill="${PUMPKIN}" stroke="${INK}" stroke-width="3.5"/>
<ellipse cx="50" cy="57" rx="25" ry="34" fill="${PUMPKIN}" stroke="${INK}" stroke-width="3.5"/>
<path d="M36 30c-7 14-7 42 0 56M64 30c7 14 7 42 0 56" fill="none" stroke="${INK}" stroke-width="2.5" opacity=".35"/>
<path d="M25 51l17-5-6 17z" fill="${LIME}" stroke="${INK}" stroke-width="3.5"/>
<path d="M75 51l-17-5 6 17z" fill="${LIME}" stroke="${INK}" stroke-width="3.5"/>
<path d="M50 61l-5 9h10z" fill="${INK}"/>
<path d="M24 72l10 7 6-6 7 8h6l7-8 6 6 10-7-4 13c-10 8-34 8-44 0z" fill="${LIME}" stroke="${INK}" stroke-width="3.5"/>
<path d="M40 73v9M50 74v10M60 73v9" stroke="${INK}" stroke-width="3" fill="none"/>
</svg>`;
}

/** Yurei: a limp-armed paper-white ghost with a forehead triangle, wrapped in a hard lime aura. */
export function yurei(): string {
  return `${open("0 0 80 108", "art art-yurei")}
<ellipse cx="40" cy="52" rx="38" ry="48" fill="${LIME}" opacity=".16"/>
<ellipse cx="40" cy="52" rx="38" ry="48" fill="none" stroke="${LIME}" stroke-width="2.5" stroke-dasharray="3 6"/>
<path d="M40 8c-17 0-25 15-25 33v36c0 7-4 13-9 22 9-2 14-6 17-11 3 8 8 11 13 5 3 6 9 6 12 0 5 6 10 3 13-5 3 5 8 9 17 11-5-9-9-15-9-22V41C65 23 57 8 40 8z" fill="${PAPER}" stroke="${INK}" stroke-width="3.5"/>
<path d="M15 60c-9 2-12 10-9 18M65 60c9 2 12 10 9 18" fill="none" stroke="${INK}" stroke-width="3.5"/>
<path d="M28 16h24l-12 15z" fill="${PAPER}" stroke="${INK}" stroke-width="3"/>
<path d="M24 38l9 3M56 38l-9 3" stroke="${INK}" stroke-width="3" fill="none"/>
<ellipse cx="30" cy="46" rx="4" ry="6" fill="${INK}"/>
<ellipse cx="50" cy="46" rx="4" ry="6" fill="${INK}"/>
<ellipse cx="40" cy="62" rx="3.5" ry="5" fill="${INK}"/>
</svg>`;
}

/** Paper lantern (chochin). */
export function chochin(color: string, glyph = ""): string {
  const g = glyph ? `<text x="35" y="58" text-anchor="middle" font-size="22" font-weight="900" fill="${INK}" font-family="'Hiragino Mincho ProN','Yu Mincho',serif">${glyph}</text>` : "";
  return `${open("0 0 70 104", "art art-chochin")}
<circle cx="35" cy="48" r="33" fill="${color}" opacity=".2" class="halo"/>
<path d="M35 0v8" stroke="${INK}" stroke-width="3" fill="none"/>
<rect x="21" y="8" width="28" height="8" fill="${INK}"/>
<path d="M21 16C3 28 3 70 21 82h28c18-12 18-54 0-66z" fill="${color}" stroke="${INK}" stroke-width="3.5"/>
<path d="M9 34q26 8 52 0M5 49q30 9 60 0M7 64q28 8 56 0" fill="none" stroke="${INK}" stroke-width="2.5"/>
<rect x="21" y="82" width="28" height="8" fill="${INK}"/>
<path d="M35 90v10" stroke="${INK}" stroke-width="3" fill="none"/>
${g}
</svg>`;
}

/** Tiny lantern for progress rows. */
export function miniLantern(lit: boolean): string {
  const c = lit ? LIME : DIM;
  return `<svg class="mini-lantern${lit ? " lit" : ""}" viewBox="0 0 24 34" aria-hidden="true" focusable="false" stroke-linejoin="round"><rect x="7" y="2" width="10" height="4" fill="${INK}"/><path d="M7 6C0 11 0 23 7 28h10c7-5 7-17 0-22z" fill="${c}" stroke="${INK}" stroke-width="2"/><path d="M2 14q10 3 20 0M2 21q10 3 20 0" fill="none" stroke="${INK}" stroke-width="1.5"/><rect x="7" y="28" width="10" height="4" fill="${INK}"/></svg>`;
}

const MAKERS: Record<string, (a: string[]) => string> = {
  jack: () => jack(),
  yurei: () => yurei(),
  chochin: ([c, glyph]) => chochin(c === "verm" ? VERM : c === "paper" ? PAPER : PUMPKIN, glyph ?? ""),
};

/** Fill every `[data-mascot="name:arg:arg"]` slot with its art. */
export function initMascots(root: ParentNode = document) {
  for (const el of Array.from(root.querySelectorAll<HTMLElement>("[data-mascot]"))) {
    const [name, ...args] = el.dataset.mascot!.split(":");
    const make = MAKERS[name];
    if (make && !el.firstChild) el.innerHTML = make(args);
  }
}
