// How a name is set on the front of a card. Black, Adam, Car, Rain, Bunker and SF all print it here, so it stands in the same
// place whichever card is picked: from the top left, as large as fits between the card's two margins, which are also the edges
// of the wordmark. Letters carry a little empty room on their left, so each line is moved back by its own and the ink lines up.
import { PASS } from "@/lib/crew/pass";
import { wordmark } from "@/lib/mark/wordmark";
import type { Words } from "./front";

export const EDGE = 18;
const WIDE = PASS.width - EDGE * 2;
const TOP = 46; // the top of the capitals, clear of the slot the strap goes through
const TRACK = -0.045;

/** One line for one word; otherwise the two lines that come out most even, so neither is longer than it must be. */
export function nameLines(name: string): string[] {
  const words = name.trim().split(/\s+/).filter(Boolean);
  let best = [words.join(" ")];
  let least = Infinity;
  for (let i = 1; i < words.length; i++) {
    const pair = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
    const longest = Math.max(...pair.map((l) => l.length));
    if (longest < least) [best, least] = [pair, longest];
  }
  return best;
}

type Ink = {
  name: string;
  role: string;
  /** how strongly "Your name" shows before there is one */
  unnamed?: number;
  /** the role under the name, or along the foot with the city at the other margin */
  roleAt?: "name" | "foot";
  /** the name ends at the foot, where the picture needs the top */
  at?: "top" | "foot";
};

export function printName(c: CanvasRenderingContext2D, d: Words, font: string, { name, role, unnamed = 0.3, roleAt = "name", at = "top" }: Ink) {
  c.textBaseline = "alphabetic";
  c.textAlign = "left";
  const lines = nameLines(d.name.trim() || d.unnamed);
  const set = (weight: number, size: number, track: number) => {
    c.font = `${weight} ${size}px ${font}`;
    c.letterSpacing = `${size * track}px`;
  };
  /** Ink to ink: without the room before the first letter, or the room and tracking after the last. */
  const ink = (text: string) => {
    const m = c.measureText(text);
    return { left: -m.actualBoundingBoxLeft, wide: m.actualBoundingBoxLeft + m.actualBoundingBoxRight };
  };
  set(600, 100, TRACK);
  const longest = Math.max(1, ...lines.map((l) => ink(l).wide));
  const size = Math.min(lines.length > 1 ? 60 : 84, (WIDE / longest) * 100);
  set(600, size, TRACK);
  c.fillStyle = name;
  c.globalAlpha = d.name.trim() ? 1 : unnamed;
  const tall = (lines.length - 1) * size * 0.95;
  const first = at === "top" ? TOP + size * 0.71 : PASS.height - EDGE - 27 - tall;
  const last = first + tall;
  lines.forEach((l, i) => c.fillText(l, EDGE - ink(l).left, first + i * size * 0.95));
  c.globalAlpha = 1;
  set(500, 15, -0.013);
  c.fillStyle = role;
  const [title, city] = [d.title.trim(), d.city.trim()];
  if (roleAt === "name") {
    const both = [title, city].filter(Boolean).join(", ");
    c.fillText(both, EDGE - ink(both).left, last + 27);
    return;
  }
  const foot = PASS.height - EDGE;
  if (title) c.fillText(title, EDGE - ink(title).left, foot);
  if (city) {
    const m = ink(city);
    // a long title keeps the foot to itself, and the city goes above it
    const room = WIDE - (title ? ink(title).wide : 0) - m.wide > 16;
    if (room) c.fillText(city, PASS.width - EDGE - m.wide - m.left, foot);
    else c.fillText(city, EDGE - m.left, foot - 20);
  }
}

/** The wordmark along the foot, margin to margin. */
export function printMark(c: CanvasRenderingContext2D, ink: string) {
  const z = WIDE / wordmark.width;
  c.save();
  c.fillStyle = ink;
  c.translate(EDGE, PASS.height - EDGE - wordmark.height * z);
  c.scale(z, z);
  c.fill(new Path2D(wordmark.path), "evenodd");
  c.restore();
}
