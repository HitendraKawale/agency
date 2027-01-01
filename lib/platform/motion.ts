// Motion for /admin and /c. One place for every duration, distance and delay, so the table in
// DIRECTION.md ("Motion") and the code cannot drift apart. CSS reads these as custom properties
// (`motionVars`, set on the platform root with `vars()` from lib/utils); JS that needs a number imports the constants.
//
// Rules, from DIRECTION.md and the microinteraction brief:
//   - Animate transform and opacity only. A tone change fades an overlay in; it never transitions a colour. The
//     one exception is a hover leaving (`micro.hoverOut`), as in Linear: on at once, off over 150ms.
//   - Microinteractions run 80 to 200ms. `table.sheet`, `table.liveUpdate` and `table.signed` are longer
//     because the table says so, and none of them is a microinteraction.
//   - No row entrance animation, no page transitions.
//   - No success animation before the server confirms, on money (send, issue, pay) or acceptance.
//   - Reduced motion: components/platform/motion.css sets every distance to 0 and every scale to 1, so only opacity moves.
/** The one curve the site moves on (--ease-expo in app/globals.css). */
export const easeExpo = "cubic-bezier(0.16, 1, 0.3, 1)";

/** Linear's curve for small fades: tooltips and a hover leaving (their --ease-out-quad). */
export const easeOutQuad = "cubic-bezier(0.25, 0.46, 0.45, 0.94)";

/** A spring that never overshoots, as CSS `linear()`: `response` is Apple's, in seconds, sampled over `length`. */
function springCurve(response: number, length: number): string {
  const w = (2 * Math.PI) / response;
  const at = (t: number) => 1 - (1 + w * t) * Math.exp(-w * t);
  const steps = 20;
  return `linear(${Array.from({ length: steps + 1 }, (_, i) => (at((i / steps) * length) / at(length)).toFixed(3)).join(", ")})`;
}

/**
 * Linear's menu springs, read from their app's code on 22 Dec 2026 and sampled into `linear()`: tension 1500
 * opening and 2500 closing, friction 100, so neither overshoots. Their opacity target is 2, which is why a menu
 * is solid at 52ms while its last 2% of size settles until 265ms (`micro.menuSolid`, `micro.menuOpen`).
 */
export const spring = {
  /** a surface or a row travelling: no overshoot, 90% there in 185ms, settled at `table.travel` */
  surface: springCurve(0.3, 0.34),
  open: "linear(0, 0.189, 0.438, 0.624, 0.752, 0.837, 0.897, 0.934, 0.96, 0.976, 0.988, 0.995, 1)",
  close: "linear(0, 0.107, 0.305, 0.497, 0.652, 0.768, 0.856, 0.91, 0.946, 0.969, 0.984, 0.994, 1)",
} as const;

/** DIRECTION.md "Motion" table, in ms. */
export const table = {
  /** Cmd K and dialogs: fade plus a 4px rise */
  overlayOpen: 160,
  overlayClose: 120,
  /** Space: the peek pushes in from the right edge on `spring.surface`; the list ends where it begins, all the way */
  peek: 340,
  /** a row moves to its new group: `spring.surface` */
  travel: 340,
  /** a row that arrives among others waits this long, until the ones making room are off its place */
  makeRoom: 120,
  /** X or click: the row's tone fades in; the bulk bar rises */
  select: 80,
  /** a property changes: applied at once, the glyph morphs; a server failure rolls it back with a toast */
  propertyChange: 160,
  /** a Room push: the changed row pulses and fades. Nothing moves */
  liveUpdate: 600,
  /** accept, step 3: the signature settles and the timeline draws in. Starts only after the server confirms */
  signed: 700,
  /** skeleton to content */
  skeleton: 120,
} as const;

/** Distances for the transforms above, in px. */
export const distance = {
  overlayRise: 4,
} as const;

/**
 * The phone's sheet (components/platform/morph-sheet.tsx): the row you press grows into it. Springs for Motion, since
 * a finger can catch it. No bounce unless a finger threw it (Apple, Designing Fluid Interfaces).
 */
export const sheet = {
  open: { type: "spring", visualDuration: 0.32, bounce: 0, restDelta: 0.002, restSpeed: 0.02 },
  close: { type: "spring", visualDuration: 0.28, bounce: 0, restDelta: 0.002, restSpeed: 0.02 },
  /** let go before it closes: it goes back at the finger's speed, with a trace of bounce */
  settle: { type: "spring", visualDuration: 0.32, bounce: 0.18 },
  /** px pulled down, or px a second, that close it */
  travel: 96,
  flick: 520,
  /** px of movement before a press is a pull */
  slop: 6,
  /** the most it lifts when pulled up */
  lift: 28,
  /** the most it shrinks under the finger, and the page behind it steps back */
  shrink: 0.1,
  recede: 0.06,
  rowRadius: 8,
  radius: 20,
} as const;

/**
 * A card dragged on the Pipeline's board (pipeline/use-card-drag.ts). The numbers are Bakai Tolondu uulu's, read from
 * bakai.me/lab/pipeline's code on 25 Dec 2026. Times in ms, distances in px.
 */
export const board = {
  /** px a mouse moves before a press lifts the card; a finger holds still for `hold` instead */
  slop: 4,
  touchSlop: 8,
  hold: 220,
  /** its shadow arrives as it leaves the board */
  lift: 160,
  /** it leans up to `lean` degrees, reached at `leanAt` px a second */
  lean: 7,
  leanAt: 1400,
  leanSpring: { stiffness: 300, damping: 30, mass: 0.6 },
  /** the other cards make room */
  gap: 240,
  /** let go: longer the further it has to go, never past `landMax` */
  landMin: 180,
  landMax: 320,
  landSpeed: 2.4,
  land: [0.25, 0.7, 0.2, 1],
  settle: [0.19, 1, 0.22, 1],
  /** this near an edge the board scrolls, at most `edgeSpeed` px a frame */
  edge: 90,
  edgeSpeed: 22,
  /** how far outside a column still counts as over it */
  reach: 60,
  /** switching to the board: each column rises this long after the one before */
  arrive: 340,
  stagger: 40,
  /** the tick when work starts draws, and stays this long */
  tick: 500,
  tickEase: [0.77, 0, 0.175, 1],
  tickStays: 1600,
} as const;

/** The fill behind the chosen tab, sliding to the next. */
export const tabSlide = { type: "spring", visualDuration: 0.22, bounce: 0 } as const;

/** Microinteractions, in ms. All between 80 and 200, except where a comment says why. */
export const micro = {
  /** a button is pressed: scale down, release */
  press: 80,
  /** J/K: the cursor travels to the next row */
  cursor: 160,
  /** the peek or the thread shows the next item: it arrives from the side it came from */
  swap: 180,
  /** a page that loads faster than this never shows its skeleton */
  skeletonAfter: 200,
  /** a key hint flashes when its key is pressed */
  kbdFlash: 120,
  /** a toggle's knob */
  toggle: 140,
  /** a menu is solid this soon after it opens */
  menuSolid: 52,
  /** its size settles on `spring.open`: 90% there at 140ms, the rest is a tail nobody waits for */
  menuOpen: 265,
  /** `spring.close`; it stays solid for the first `menuHold` ms, then fades */
  menuClose: 133,
  menuHold: 34,
  /** a tooltip fades in */
  tooltip: 120,
  /** a hover shows at once and fades over this when the pointer leaves */
  hoverOut: 150,
  /** a total changes: the digits roll */
  rollingTotal: 160,
  /** copy: the icon swaps to a tick */
  copy: 160,
  /** an optimistic message appears in the feed, before the server confirms */
  optimisticSend: 160,
  /** a scope item's chevron turns as it opens */
  disclose: 120,
} as const;

/**
 * Tooltip delay group (Linear video, 11:30). The first tooltip waits `first`; while the pointer keeps
 * scanning across icon buttons, the next ones appear at once, until it rests for `groupTimeout`.
 */
export const tooltipGroup = {
  first: 500,
  between: 0,
  groupTimeout: 300,
} as const;

/** Press, menu pop-in, focus-tick start and key-hint flash scales. */
export const scale = {
  press: 0.97,
  menuPop: 0.98,
  kbdFlash: 1.15,
} as const;

const ms = (n: number) => `${n}ms`;
const px = (n: number) => `${n}px`;

/** Custom properties for the platform root (`style={motionVars}`). components/platform/motion.css reads them. */
export const motionVars = {
  "--m-ease": easeExpo,
  "--m-ease-quad": easeOutQuad,
  "--m-spring-open": spring.open,
  "--m-spring-close": spring.close,
  "--m-overlay-open": ms(table.overlayOpen),
  "--m-overlay-close": ms(table.overlayClose),
  "--m-peek": ms(table.peek),
  "--m-spring-surface": spring.surface,
  "--m-select": ms(table.select),
  "--m-property": ms(table.propertyChange),
  "--m-live": ms(table.liveUpdate),
  "--m-signed": ms(table.signed),
  "--m-skeleton": ms(table.skeleton),
  "--m-press": ms(micro.press),
  "--m-travel": ms(table.travel),
  "--m-skeleton-after": ms(micro.skeletonAfter),
  "--m-kbd-flash": ms(micro.kbdFlash),
  "--m-toggle": ms(micro.toggle),
  "--m-menu-solid": ms(micro.menuSolid),
  "--m-menu-open": ms(micro.menuOpen),
  "--m-menu-close": ms(micro.menuClose),
  "--m-menu-hold": ms(micro.menuHold),
  "--m-hover-out": ms(micro.hoverOut),
  "--m-tooltip": ms(micro.tooltip),
  "--m-roll": ms(micro.rollingTotal),
  "--m-copy": ms(micro.copy),
  "--m-send": ms(micro.optimisticSend),
  "--m-disclose": ms(micro.disclose),
  "--m-board-gap": ms(board.gap),
  "--m-board-ease": "cubic-bezier(0.23, 1, 0.32, 1)",
  "--m-board-arrive": ms(board.arrive),
  "--m-rise": px(distance.overlayRise),
  "--m-press-scale": String(scale.press),
  "--m-pop-scale": String(scale.menuPop),
  "--m-flash-scale": String(scale.kbdFlash),
} as const satisfies Record<`--${string}`, string>;
