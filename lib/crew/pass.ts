// The three cards a crew member can pick, and what is true of all of them. What each looks like is in
// components/platform/join/cards: Black (our mark raised out of a black card), Adam (the two hands
// of the Creation, all colour, with BLANK printed over them in black) and Car (the homepage's car, heating up under your name).

/** The card, in its own units. */
export const PASS = { width: 300, height: 424, ground: "#070707" } as const;

export const heat = ["#2b75dd", "#6099da", "#8bbccd", "#94d1b3", "#b8da96", "#e8ce76", "#f39e51", "#e86634", "#db3d25"] as const;

export const passStyles = ["black", "adam", "car"] as const;
export type PassStyle = (typeof passStyles)[number];
export const styleLabel: Record<PassStyle, string> = { black: "Black", adam: "Adam", car: "Car" };

export const isStyle = (v: unknown): v is PassStyle => passStyles.includes(v as PassStyle);

/** A person's card: the one they chose, or one that is always the same for their name. */
export function styleOf(chosen: string | null | undefined, name: string): PassStyle {
  if (isStyle(chosen)) return chosen;
  // the Adam card took the place of one called Heat, and whoever picked that has this
  if (chosen === "heat") return "adam";
  let h = 2166136261;
  for (const c of name) h = Math.imul(h ^ (c.codePointAt(0) ?? 0), 16777619);
  return passStyles[(h >>> 0) % passStyles.length] ?? "black";
}

export const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" }).format(new Date(iso));

/** What the back of a finished badge says. */
export const passBack = (invitedBy: string | null, joinedIso: string) => [...(invitedBy ? [`${invitedBy} invited you.`] : []), `On the crew since ${day(joinedIso)}.`];

/** How far a name being typed has brought its card to life; all the way at seven letters. */
export const burnt = (name: string) => Math.min(1, [...name.replace(/\s/g, "")].length / 7);
