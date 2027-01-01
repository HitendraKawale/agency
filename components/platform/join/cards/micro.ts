// The back of a crew card reads like the label on the back of a device: who designed it and where, with India's and the UK's
// flags and our BI mark, the model, three ratings taken from the card's own front, that it belongs to one person and the day it
// was issued, with three dots beside it, and a band of stripes across it in the card's own colours, as on a cassette
// box. Set in a
// 5 by 7 dot-matrix face, drawn here dot by dot.
import type { PassStyle } from "@/lib/crew/pass";
import { BI } from "@/lib/mark/bi-icon";
import { PASS, styleLabel } from "@/lib/crew/pass";
import { PAPER, SEA } from "./mclovin";

/** Each glyph is seven rows of five: 1 is a dot. */
const GLYPHS: Record<string, string> = {
  "0": "01110 10001 10011 10101 11001 10001 01110",
  "1": "00100 01100 00100 00100 00100 00100 01110",
  "2": "01110 10001 00001 00010 00100 01000 11111",
  "3": "11111 00010 00100 00010 00001 10001 01110",
  "4": "00010 00110 01010 10010 11111 00010 00010",
  "5": "11111 10000 11110 00001 00001 10001 01110",
  "6": "00110 01000 10000 11110 10001 10001 01110",
  "7": "11111 00001 00010 00100 01000 01000 01000",
  "8": "01110 10001 10001 01110 10001 10001 01110",
  "9": "01110 10001 10001 01111 00001 00010 01100",
  A: "01110 10001 10001 11111 10001 10001 10001",
  B: "11110 10001 10001 11110 10001 10001 11110",
  C: "01110 10001 10000 10000 10000 10001 01110",
  D: "11100 10010 10001 10001 10001 10010 11100",
  E: "11111 10000 10000 11110 10000 10000 11111",
  F: "11111 10000 10000 11110 10000 10000 10000",
  G: "01110 10001 10000 10111 10001 10001 01111",
  H: "10001 10001 10001 11111 10001 10001 10001",
  I: "01110 00100 00100 00100 00100 00100 01110",
  J: "00111 00010 00010 00010 00010 10010 01100",
  K: "10001 10010 10100 11000 10100 10010 10001",
  L: "10000 10000 10000 10000 10000 10000 11111",
  M: "10001 11011 10101 10101 10001 10001 10001",
  N: "10001 10001 11001 10101 10011 10001 10001",
  O: "01110 10001 10001 10001 10001 10001 01110",
  P: "11110 10001 10001 11110 10000 10000 10000",
  Q: "01110 10001 10001 10001 10101 10010 01101",
  R: "11110 10001 10001 11110 10100 10010 10001",
  S: "01111 10000 10000 01110 00001 00001 11110",
  T: "11111 00100 00100 00100 00100 00100 00100",
  U: "10001 10001 10001 10001 10001 10001 01110",
  V: "10001 10001 10001 10001 10001 01010 00100",
  W: "10001 10001 10001 10101 10101 10101 01010",
  X: "10001 10001 01010 00100 01010 10001 10001",
  Y: "10001 10001 10001 01010 00100 00100 00100",
  Z: "11111 00001 00010 00100 01000 10000 11111",
  ".": "00000 00000 00000 00000 00000 01100 01100",
  ":": "00000 01100 01100 00000 01100 01100 00000",
  "+": "00000 00100 00100 11111 00100 00100 00000",
  "-": "00000 00000 00000 11111 00000 00000 00000",
  "°": "01100 10010 10010 01100 00000 00000 00000",
  "/": "00000 00001 00010 00100 01000 10000 00000",
  "'": "00100 00100 01000 00000 00000 00000 00000",
  "~": "00000 00000 01000 10101 00010 00000 00000",
  "²": "01100 00010 00100 01110 00000 00000 00000",
  " ": "00000 00000 00000 00000 00000 00000 00000",
};

/** How wide `text` is in dot-matrix at `pitch` units a dot: five dots and a gap a letter, less the last gap. */
const dotsWide = (text: string, pitch: number) => (text.length * 6 - 1) * pitch;

/** Set `text` in dot-matrix with its top left at x, y. `align` "right" puts its right edge at x. */
function dots(c: CanvasRenderingContext2D, text: string, x: number, y: number, pitch: number, align: "left" | "right" | "center" = "left") {
  const left = align === "right" ? x - dotsWide(text, pitch) : align === "center" ? x - dotsWide(text, pitch) / 2 : x;
  const r = pitch * 0.5;
  c.beginPath();
  [...text.toUpperCase()].forEach((ch, i) => {
    const rows = (GLYPHS[ch] ?? GLYPHS[" "] ?? "").split(" ");
    rows.forEach((row, ry) =>
      [...row].forEach((on, rx) => {
        if (on !== "1") return;
        const cx = left + (i * 6 + rx + 0.5) * pitch;
        const cy = y + (ry + 0.5) * pitch;
        c.moveTo(cx + r, cy);
        c.arc(cx, cy, r, 0, Math.PI * 2);
      }),
    );
  });
  c.fill();
}

/** What each card rates, from its front: Black's lacquer, Adam's two hands, the car's heat, the rain's fall, the lightbox's
 * mains, the bunker's glass. */
const RATINGS: Record<PassStyle, readonly [string, string, string]> = {
  black: ["FINISH: LACQUER", "MARK: RAISED", "COLOUR: BLACK"],
  adam: ["INPUT: TWO HANDS", "GAP: 3 MM", "COLOUR: ALL"],
  car: ["OPERATING TEMP", "20° TO 120°C", "KEEP TYRES WARM"],
  rain: ["GRAVITY: 9.81 M/S²", "DITHER: 8 X 8", "KEEP UPRIGHT"],
  sign: ["INPUT: 230V~ 50HZ", "POWER: 12W LED", "USE AFTER DARK"],
  bunker: ["WALLS: GLASS BLOCK", "LIGHT: RED", "OPEN ALL NIGHT"],
  sf: ["SPAN: 1280 M", "COLOUR: INTL ORANGE", "FOG: LIKELY"],
  mclovin: ["VALID IN: HAWAII", "AGE: 25", "ONE NAME ONLY"],
};

const pitch = 1;
const LEFT = 18;
const RIGHT = 160;
/** Lines of dot-matrix, one under another, from y. */
const lines = (c: CanvasRenderingContext2D, x: number, y: number, text: readonly string[]) => text.forEach((t, i) => dots(c, t, x, y + i * 11, pitch));

/** India's flag in one ink: three bars, the middle one broken by the wheel. */
function india(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const bar = h / 4;
  const r = bar * 0.95;
  c.fillRect(x, y, w, bar);
  c.fillRect(x, y + h - bar, w, bar);
  c.fillRect(x, y + bar * 1.5, w / 2 - r - 1.6, bar);
  c.fillRect(x + w / 2 + r + 1.6, y + bar * 1.5, w / 2 - r - 1.6, bar);
  c.lineWidth = 1.1;
  c.beginPath();
  c.arc(x + w / 2, y + h / 2, r, 0, Math.PI * 2);
  c.stroke();
}

/** The Union Flag in one ink: the saltire, then the cross over it with the ground cut round it. */
function union(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, ground: string) {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.lineCap = "butt";
  c.lineWidth = h * 0.2;
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(x + w, y + h);
  c.moveTo(x + w, y);
  c.lineTo(x, y + h);
  c.stroke();
  const cross = (width: number, colour: string) => {
    c.fillStyle = colour;
    c.fillRect(x + w / 2 - width / 2, y, width, h);
    c.fillRect(x, y + h / 2 - width / 2, w, width);
  };
  cross(h * 0.48, ground);
  cross(h * 0.26, c.strokeStyle as string);
  c.restore();
}

/** Each card's stripes, top to bottom. */
const grey = ["#3a3a3a", "#5a5a5a", "#7d7d7d", "#a4a4a4", "#cfcfcf"];
const STRIPES: Record<PassStyle, readonly string[]> = {
  black: grey,
  adam: ["#4454c4", "#2fb2f4", "#5ef56f", "#fba636", "#d23105"],
  car: ["#2b75dd", "#8bbccd", "#e8ce76", "#f39e51", "#db3d25"],
  rain: ["#5c1800", "#8f2600", "#c23300", "#e63c00", "#ff4300"],
  sign: ["rgba(255,255,255,.18)", "rgba(255,255,255,.34)", "rgba(255,255,255,.52)", "rgba(255,255,255,.74)", "#fff"],
  bunker: ["#F4D9B8", "#e8a07c", "#ff6a3d", "#ff2a12", "#b81400"],
  sf: ["#12568f", "#3b97c4", "#fff1e2", "#ffb27a", "#f2502a"],
  mclovin: ["#c6d0e6", "#9fafd3", "#788ebf", "#576fa6", "#37508a"],
};

/** A day as 30.12.2026, India time. */
const stamp = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(iso)).replaceAll("/", ".");

/** Print the back's label for `style` into `b`, already scaled to card units, between the wordmark and the email. `issued` is
 * when the card was given, as an ISO date. */
export function backMicro(b: CanvasRenderingContext2D, style: PassStyle, issued: string) {
  b.save();
  b.fillStyle = b.strokeStyle = style === "mclovin" ? SEA : style === "bunker" ? "rgb(222,200,172)" : "rgb(190,190,190)";
  const top = 170;

  lines(b, LEFT, top, ["DESIGNED BY BLANK", "IN INDIA AND THE UK"]);
  lines(b, RIGHT, top, ["MODEL", `CREW CARD ${styleLabel[style].toUpperCase()}`]);

  lines(b, LEFT, top + 36, RATINGS[style]);
  // our mark in a rounded box, then the two flags
  const y = top + 37;
  b.lineWidth = 1.5;
  b.beginPath();
  b.roundRect(RIGHT, y - 1, 30, 22, 5);
  b.stroke();
  b.save();
  b.translate(RIGHT + 6, y + 10 - (18 * 240) / 304 / 2);
  b.scale(18 / 304, 18 / 304);
  b.fill(new Path2D(BI.path), "evenodd");
  b.restore();
  india(b, RIGHT + 40, y, 32, 20);
  union(b, RIGHT + 82, y, 40, 20, style === "mclovin" ? PAPER : PASS.ground);

  lines(b, LEFT, top + 83, ["ONE PERSON ONLY", "NOT TRANSFERABLE"]);
  lines(b, RIGHT, top + 83, ["ISSUED", stamp(issued)]);
  b.beginPath();
  for (const i of [0, 1, 2]) b.arc(PASS.width - 18 - 4.5 - i * 18, top + 83 + 8.5, 4.5, 0, Math.PI * 2);
  b.fill();

  // the stripes run across the card and off both sides, between the label and the email
  STRIPES[style].forEach((colour, i) => {
    b.fillStyle = colour;
    b.fillRect(0, 298 + i * 2.6, PASS.width, 1.9);
  });
  b.restore();
}
