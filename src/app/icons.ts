/**
 * Animated explainer icons: flat five-ink palette, hard outlines, gentle CSS loops (see style.css, `.ico`).
 * All are decorative (aria-hidden); the meaning is always carried by nearby text.
 * Without animation (prefers-reduced-motion) every icon rests in a readable "finished" pose.
 */
import { INK, LIME, PAPER, PUMPKIN, VERM, yurei } from "./mascots";

const OPEN = (name: string) =>
  `<svg class="ico i-${name}" viewBox="0 0 64 64" aria-hidden="true" focusable="false" stroke-linejoin="round" stroke-linecap="round">`;
const OL = `stroke="${INK}" stroke-width="3"`;
let uid = 0;

/** Padlock: shackle drops shut, the lock thunks, a hanko stamp lands. */
const lock = () => `${OPEN("lock")}
<g class="lk-body"><g class="lk-shackle"><path d="M20 30V21a12 12 0 0 1 24 0v9" fill="none" stroke="${INK}" stroke-width="7"/><path d="M20 30V21a12 12 0 0 1 24 0v9" fill="none" stroke="${PAPER}" stroke-width="2.5"/></g>
<rect x="10" y="30" width="38" height="28" fill="${PUMPKIN}" ${OL}/><rect x="26" y="38" width="6" height="11" fill="${INK}"/></g>
<g class="lk-stamp"><rect x="38" y="40" width="20" height="20" fill="${VERM}" ${OL} transform="rotate(8 48 50)"/><text x="48" y="55" text-anchor="middle" font-size="14" font-weight="900" fill="${PAPER}" font-family="'Hiragino Mincho ProN','Yu Mincho',serif" transform="rotate(8 48 50)">封</text></g>
</svg>`;

/** One page fans out into three; "2/3" says any two are enough. */
const split = () => `${OPEN("split")}
<g class="sp sp1"><rect x="20" y="8" width="24" height="38" fill="${PAPER}" ${OL}/><rect x="20" y="8" width="24" height="7" fill="${VERM}" ${OL}/></g>
<g class="sp sp3"><rect x="20" y="8" width="24" height="38" fill="${PAPER}" ${OL}/><rect x="20" y="8" width="24" height="7" fill="${VERM}" ${OL}/></g>
<g class="sp sp2"><rect x="20" y="8" width="24" height="38" fill="${PAPER}" ${OL}/><rect x="20" y="8" width="24" height="7" fill="${VERM}" ${OL}/><rect x="25" y="21" width="14" height="14" fill="${INK}"/><rect x="28" y="24" width="4" height="4" fill="${PAPER}"/><rect x="34" y="30" width="3" height="3" fill="${PAPER}"/></g>
<g class="sp-badge"><rect x="35" y="45" width="27" height="16" fill="${LIME}" ${OL}/><text x="48.5" y="57.5" text-anchor="middle" font-size="11" font-weight="900" fill="${INK}" font-family="Impact,'Arial Narrow',sans-serif">2/3</text></g>
</svg>`;

/** A printer pushes a fresh page out of its front slot. */
const print = () => { const id = `pc${++uid}`; return `${OPEN("print")}
<defs><clipPath id="${id}"><rect x="0" y="43" width="64" height="21"/></clipPath></defs>
<rect x="16" y="6" width="32" height="18" fill="${PAPER}" ${OL}/>
<g clip-path="url(#${id})"><g class="pr-sheet"><rect x="17" y="30" width="30" height="32" fill="${PAPER}" ${OL}/><rect x="22" y="36" width="12" height="12" fill="${INK}"/><rect x="25" y="39" width="4" height="4" fill="${PAPER}"/><path d="M38 38h5M38 43h5M22 54h21" ${OL} stroke-width="2.5" fill="none"/></g></g>
<rect x="5" y="22" width="54" height="22" fill="${PUMPKIN}" ${OL}/><rect x="13" y="38" width="38" height="4" fill="${INK}"/><rect x="46" y="27" width="6" height="5" fill="${LIME}" stroke="${INK}" stroke-width="2"/>
</svg>`; };

/** A scanner beam sweeps a QR; the missing piece pops back into place. */
const repair = () => `${OPEN("repair")}
<rect x="9" y="9" width="46" height="46" fill="${PAPER}" ${OL}/>
<g fill="${INK}"><rect x="14" y="14" width="10" height="10"/><rect x="27" y="14" width="10" height="10"/><rect x="14" y="27" width="10" height="10"/><rect x="27" y="27" width="10" height="10"/><rect x="14" y="40" width="10" height="10"/><rect x="27" y="40" width="10" height="10"/><rect x="40" y="14" width="10" height="10"/><rect x="40" y="40" width="10" height="10"/></g>
<rect x="40" y="27" width="10" height="10" fill="none" stroke="${VERM}" stroke-width="2" stroke-dasharray="3 2"/>
<rect class="rp-fix" x="40" y="27" width="10" height="10" fill="${PUMPKIN}" ${OL} stroke-width="2.5"/>
<rect class="rp-beam" x="5" y="11" width="54" height="5" fill="${LIME}" stroke="${INK}" stroke-width="2"/>
</svg>`;

/** Pencil writing a squiggle. */
const pencil = () => `${OPEN("pencil")}
<path class="pn-line" pathLength="1" d="M6 52q7-14 14 0t14 0 14 0 12 0" fill="none" stroke="${INK}" stroke-width="3.5"/>
<g class="pn-pen"><g transform="translate(14 52) rotate(-34) scale(.72)"><polygon points="0,0 -4.5,-10 4.5,-10" fill="${PAPER}" ${OL}/><polygon points="0,0 -1.7,-4 1.7,-4" fill="${INK}"/><rect x="-4.5" y="-34" width="9" height="24" fill="${PUMPKIN}" ${OL}/><rect x="-4.5" y="-40" width="9" height="6" fill="${VERM}" ${OL}/></g></g>
</svg>`;

/** A key goes into a round lock plate (seen face-on) and makes a quarter turn about the keyhole. */
const key = () => `${OPEN("key")}
<circle cx="32" cy="32" r="26" fill="${PAPER}" ${OL}/>
<rect x="30" y="3" width="4" height="7" fill="${INK}"/><rect x="54" y="30" width="7" height="4" fill="${INK}"/>
<circle cx="32" cy="32" r="5" fill="${INK}"/><rect x="30.5" y="32" width="3" height="9" fill="${INK}"/>
<g class="ky-key"><rect x="9" y="26" width="46" height="12" rx="6" fill="${LIME}" ${OL} stroke-width="2.5"/><circle cx="32" cy="32" r="3" fill="${INK}"/></g>
</svg>`;

/** Three pages slide apart along dashed cut lines. */
const pages = () => `${OPEN("pages")}
<path d="M23 8v50M41 8v50" stroke="${INK}" stroke-width="2.5" stroke-dasharray="4 3" fill="none"/>
<g class="pg-a"><rect x="4" y="12" width="17" height="40" fill="${PAPER}" ${OL}/><rect x="4" y="12" width="17" height="7" fill="${VERM}" ${OL}/><text x="12.5" y="42" text-anchor="middle" font-size="14" font-weight="900" fill="${INK}" font-family="Impact,'Arial Narrow',sans-serif">1</text></g>
<g class="pg-b"><rect x="24" y="12" width="16" height="40" fill="${PAPER}" ${OL}/><rect x="24" y="12" width="16" height="7" fill="${PUMPKIN}" ${OL}/><text x="32" y="42" text-anchor="middle" font-size="14" font-weight="900" fill="${INK}" font-family="Impact,'Arial Narrow',sans-serif">2</text></g>
<g class="pg-c"><rect x="43" y="12" width="17" height="40" fill="${PAPER}" ${OL}/><rect x="43" y="12" width="17" height="7" fill="${LIME}" ${OL}/><text x="51.5" y="42" text-anchor="middle" font-size="14" font-weight="900" fill="${INK}" font-family="Impact,'Arial Narrow',sans-serif">3</text></g>
</svg>`;

/** Scanner viewfinder with a sweeping beam. */
const scan = () => `${OPEN("scan")}
<g fill="${INK}"><rect x="19" y="19" width="9" height="9"/><rect x="31" y="19" width="9" height="9"/><rect x="19" y="31" width="9" height="9"/><rect x="43" y="31" width="4" height="9"/><rect x="31" y="43" width="9" height="4"/><rect x="43" y="19" width="4" height="9"/></g>
<path d="M4 18V5h13M47 5h13v13M60 46v13H47M17 59H4V46" fill="none" stroke="${PUMPKIN}" stroke-width="5" stroke-linecap="square" stroke-linejoin="miter"/>
<rect class="sc-beam" x="8" y="14" width="48" height="4" fill="${LIME}" stroke="${INK}" stroke-width="2"/>
</svg>`;

/** Padlock swings open. */
const unlock = () => `${OPEN("unlock")}
<g class="ul-shackle"><path d="M20 30V21a12 12 0 0 1 24 0v9" fill="none" stroke="${INK}" stroke-width="7"/><path d="M20 30V21a12 12 0 0 1 24 0v9" fill="none" stroke="${PAPER}" stroke-width="2.5"/></g>
<rect x="10" y="30" width="38" height="28" fill="${PUMPKIN}" ${OL}/><rect x="26" y="38" width="6" height="11" fill="${INK}"/>
<g class="ul-spark"><path d="M54 10l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="${LIME}" stroke="${INK}" stroke-width="2"/></g>
</svg>`;

/** Candle-flame; `.go` on the wrapper shrinks it over the wipe countdown. */
const flame = () => `<svg class="ico i-flame" viewBox="0 0 32 48" aria-hidden="true" focusable="false" stroke-linejoin="round">
<g class="fl-shrink"><g class="fl-flick"><path d="M16 3C23 14 28 20 28 29a12 12 0 0 1-24 0C4 21 10 17 16 3z" fill="${PUMPKIN}" stroke="${INK}" stroke-width="3"/><path d="M16 21c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 3-6 6-11z" fill="${LIME}" stroke="${INK}" stroke-width="2"/></g></g>
<rect x="6" y="41" width="20" height="6" fill="${PAPER}" stroke="${INK}" stroke-width="3"/>
</svg>`;

const ghost = () => `<span class="ico i-ghost">${yurei()}</span>`;

const MAKERS: Record<string, () => string> = { lock, split, print, repair, pencil, key, pages, scan, unlock, flame, ghost };

/** Fill every `[data-icon="name"]` slot. */
export function initIcons(root: ParentNode = document) {
  for (const el of Array.from(root.querySelectorAll<HTMLElement>("[data-icon]"))) {
    const make = MAKERS[el.dataset.icon!];
    if (make && !el.firstChild) { el.innerHTML = make(); el.setAttribute("aria-hidden", "true"); }
  }
}

const EYE_ATTR = `class="eyeic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"`;
const EYE_PATH = `<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3.2"/>`;
/** Eye / eye-with-a-slash for the show/hide passphrase buttons. */
export const EYE = `<svg ${EYE_ATTR}>${EYE_PATH}</svg>`;
export const EYE_OFF = `<svg ${EYE_ATTR}>${EYE_PATH}<path d="M4 4l16 16"/></svg>`;
