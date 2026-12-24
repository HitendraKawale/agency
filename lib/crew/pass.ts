// The three cards a crew member can pick, and what is true of all of them. What each looks like is in
// components/platform/join/cards: Black (our mark raised out of a black card), Heat (your own initial, melting the way the
// footer's wordmark does) and Car (the homepage's car, heating up under your name).

/** The card, in its own units. */
export const PASS = { width: 300, height: 424, ground: "#070707" } as const;

export const heat = ["#2b75dd", "#6099da", "#8bbccd", "#94d1b3", "#b8da96", "#e8ce76", "#f39e51", "#e86634", "#db3d25"] as const;

export const passStyles = ["black", "heat", "car"] as const;
export type PassStyle = (typeof passStyles)[number];
export const styleLabel: Record<PassStyle, string> = { black: "Black", heat: "Heat", car: "Car" };

export const isStyle = (v: unknown): v is PassStyle => passStyles.includes(v as PassStyle);

/** A person's card: the one they chose, or one that is always the same for their name. */
export function styleOf(chosen: string | null | undefined, name: string): PassStyle {
  if (isStyle(chosen)) return chosen;
  let h = 2166136261;
  for (const c of name) h = Math.imul(h ^ (c.codePointAt(0) ?? 0), 16777619);
  return passStyles[(h >>> 0) % passStyles.length] ?? "black";
}

/** How far a name being typed has brought its card to life; all the way at seven letters. */
export const burnt = (name: string) => Math.min(1, [...name.replace(/\s/g, "")].length / 7);
