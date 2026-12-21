// Motion for /admin and /c. One place for every duration, distance and delay, so the table in
// DIRECTION.md ("Motion") and the code cannot drift apart. CSS reads these as custom properties
// (`motionVars`, set on the platform root with `vars()` from lib/utils); JS that needs a number imports the constants.
//
// Rules, from DIRECTION.md and the microinteraction brief:
//   - Animate transform and opacity only. A tone change fades an overlay in; it never transitions a colour.
//   - Microinteractions run 80 to 200ms. `table.sheet`, `table.liveUpdate` and `table.signed` are longer
//     because the table says so, and none of them is a microinteraction.
//   - No row entrance animation, no page transitions.
//   - No success animation before the server confirms, on money (send, issue, pay) or acceptance.
//   - Reduced motion: components/platform/motion.css sets every distance to 0 and every scale to 1, so only opacity moves.
/** The one curve the site moves on (--ease-expo in app/globals.css). */
export const easeExpo = "cubic-bezier(0.16, 1, 0.3, 1)";

/** DIRECTION.md "Motion" table, in ms. */
export const table = {
  /** Cmd K and dialogs: fade plus a 4px rise */
  overlayOpen: 160,
  overlayClose: 120,
  /** Space: the peek slides 24px in from the right with a fade; the list stays put */
  peek: 200,
  /** phone peek and dialog: rises from the bottom, can be dragged closed */
  sheet: 280,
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
  peekSlide: 24,
} as const;

/** A sheet rises from its own bottom edge, so its distance is its own height. */
export const sheetRise = "100%";

/** Microinteractions, in ms. All between 80 and 200. */
export const micro = {
  /** a button is pressed: scale down, release */
  press: 80,
  /** J/K: the focus tick scales in beside the row */
  focusTick: 100,
  /** a key hint flashes when its key is pressed */
  kbdFlash: 120,
  /** a toggle's knob */
  toggle: 140,
  /** a menu opens from its trigger */
  menuOpen: 120,
  menuClose: 80,
  /** a tooltip fades in */
  tooltip: 120,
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
 * The sidebar, in ms. `navFill` and `fold` are state changes and stay in the microinteraction range. `fold`
 * animates the sidebar's width, the one layout property the platform animates: the work area has to follow it.
 */
export const sidebar = {
  /** the current page's fill slides to the new item (G keys, clicks, the command menu) */
  navFill: 200,
  /** `[` folds the sidebar to a rail of icons, and back */
  fold: 200,
} as const;

/**
 * A sidebar icon acts out what it names, once, when the pointer rests on its row (Bakai Tolondu uulu's
 * animated icons, bakai.me/lab/animating-icons). These are watched, not waited on, so they run longer than a
 * microinteraction: "a gesture is not that. It is something they are watching, so it gets room to breathe."
 * `dwell` earns the gesture; leaving early speeds it up by `exitRate` to finish instead of snapping back.
 */
export const gesture = {
  dwell: 130,
  exitRate: 2.2,
  short: 640,
  medium: 760,
  long: 900,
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
  menuPop: 0.96,
  focusTickFrom: 0.4,
  kbdFlash: 1.15,
} as const;

const ms = (n: number) => `${n}ms`;
const px = (n: number) => `${n}px`;

/** Custom properties for the platform root (`style={motionVars}`). components/platform/motion.css reads them. */
export const motionVars = {
  "--m-ease": easeExpo,
  "--m-overlay-open": ms(table.overlayOpen),
  "--m-overlay-close": ms(table.overlayClose),
  "--m-peek": ms(table.peek),
  "--m-sheet": ms(table.sheet),
  "--m-select": ms(table.select),
  "--m-property": ms(table.propertyChange),
  "--m-live": ms(table.liveUpdate),
  "--m-signed": ms(table.signed),
  "--m-skeleton": ms(table.skeleton),
  "--m-press": ms(micro.press),
  "--m-focus-tick": ms(micro.focusTick),
  "--m-kbd-flash": ms(micro.kbdFlash),
  "--m-toggle": ms(micro.toggle),
  "--m-menu-open": ms(micro.menuOpen),
  "--m-menu-close": ms(micro.menuClose),
  "--m-tooltip": ms(micro.tooltip),
  "--m-roll": ms(micro.rollingTotal),
  "--m-copy": ms(micro.copy),
  "--m-send": ms(micro.optimisticSend),
  "--m-disclose": ms(micro.disclose),
  "--m-nav-fill": ms(sidebar.navFill),
  "--m-fold": ms(sidebar.fold),
  "--m-gesture-short": ms(gesture.short),
  "--m-gesture": ms(gesture.medium),
  "--m-gesture-long": ms(gesture.long),
  "--m-rise": px(distance.overlayRise),
  "--m-slide": px(distance.peekSlide),
  "--m-sheet-rise": sheetRise,
  "--m-press-scale": String(scale.press),
  "--m-pop-scale": String(scale.menuPop),
  "--m-tick-from": String(scale.focusTickFrom),
  "--m-flash-scale": String(scale.kbdFlash),
} as const satisfies Record<`--${string}`, string>;
