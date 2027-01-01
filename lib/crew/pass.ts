// The cards a crew member can pick, and what is true of all of them. What each looks like is in
// components/platform/join/cards: Black (our mark raised out of a black card), Adam (the two hands
// of the Creation in depth camera colours, over BLANK in white), Car (the homepage's car, heating up under your name),
// three of our lab scenes running live in the card: Rain (Glyph Rain's dithered letters piling up), Sign (the Neon Sign
// Scene's lightbox in a dark room) and Bunker (the Bunker Scene's building with red light through it), and SF (the Golden Gate Bridge,
// painted, which the name builds), and McLovin (the Hawaii licence from Superbad, in your name).

/** The card, in its own units. */
export const PASS = { width: 300, height: 424, ground: "#070707" } as const;

export const heat = ["#2b75dd", "#6099da", "#8bbccd", "#94d1b3", "#b8da96", "#e8ce76", "#f39e51", "#e86634", "#db3d25"] as const;

export const passStyles = ["black", "adam", "car", "rain", "sign", "bunker", "sf", "mclovin"] as const;
export type PassStyle = (typeof passStyles)[number];
export const styleLabel: Record<PassStyle, string> = { black: "Black", adam: "Adam", car: "Car", rain: "Rain", sign: "Sign", bunker: "Bunker", sf: "SF", mclovin: "McLovin" };
/** The cards there were before any scene card: a name with no choice is given one of these, so adding a card changes nobody's. */
const FIRST = ["black", "adam", "car"] as const satisfies readonly PassStyle[];
/** Cards whose picture is a whole scene: they are made only when shown, and rest as stills everywhere else. */
export const sceneStyles: readonly PassStyle[] = ["rain", "sign", "bunker", "sf"];

export const isStyle = (v: unknown): v is PassStyle => passStyles.includes(v as PassStyle);

/** A person's card: the one they chose, or one that is always the same for their name. */
export function styleOf(chosen: string | null | undefined, name: string): PassStyle {
  if (isStyle(chosen)) return chosen;
  // the Adam card took the place of one called Heat, and whoever picked that has this
  if (chosen === "heat") return "adam";
  let h = 2166136261;
  for (const c of name) h = Math.imul(h ^ (c.codePointAt(0) ?? 0), 16777619);
  return FIRST[(h >>> 0) % FIRST.length] ?? "black";
}

export const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" }).format(new Date(iso));

/** What the back of a finished badge says. */
export const passBack = (invitedBy: string | null, joinedIso: string) => [...(invitedBy ? [`${invitedBy} invited you.`] : []), `On the crew since ${day(joinedIso)}.`];

/** How far a name being typed has brought its card to life; all the way at seven letters. */
export const burnt = (name: string) => Math.min(1, [...name.replace(/\s/g, "")].length / 7);
