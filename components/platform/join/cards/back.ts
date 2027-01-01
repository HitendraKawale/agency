// The wordmark across the top of a card's back (badge.ts prints the rest: the email and who invited them). On most cards it is
// white. Adam and SF print it in red, which the badge cuts out of the black to show
// the front's picture, moving, behind it (WINDOW in badge.ts). The scene cards carry
// their scene into it: Rain's letters in the same orange dither as the falling glyphs, Sign's lit white and glowing like the
// lightbox, Bunker's in the building sign's sand with red light thrown up behind it. McLovin's back is a licence's, all in
// blue on white, with a magnetic stripe.
import type { PassStyle } from "@/lib/crew/pass";
import { PASS } from "@/lib/crew/pass";
import { wordmark } from "@/lib/mark/wordmark";
import { PAPER, SEA } from "./mclovin";

const X = 18;
const Y = 46;
const WIDE = 264;
const z = WIDE / wordmark.width;
const TALL = wordmark.height * z;
/** The Rain front's dither: 200 cells down the card's height. */
const CELL = PASS.height / 200;
const BAYER = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21];

/** What a back is printed in: every card's is white on black but McLovin's, in the licence's blue on white. */
export const backInk = (style: PassStyle) => (style === "mclovin" ? SEA : "#fff");

/** The back of the licence: white laminate with its magnetic stripe, in the blue HAWAII is lettered in. */
function licence(c: CanvasRenderingContext2D) {
  c.fillStyle = PAPER;
  c.fillRect(0, 0, PASS.width, PASS.height);
  c.fillStyle = SEA;
  c.fillRect(0, 120, PASS.width, 34);
}

function mark(c: CanvasRenderingContext2D) {
  c.save();
  c.translate(X, Y);
  c.scale(z, z);
  c.fill(new Path2D(wordmark.path), "evenodd");
  c.restore();
}

const dithered = new Map<number, HTMLCanvasElement>();
/** The wordmark in Glyph Rain's orange, lit from the upper left and passed through the 8x8 ordered dither, at `tex` pixels a unit. */
function rainMark(tex: number) {
  const made = dithered.get(tex);
  if (made) return made;
  const c = Object.assign(document.createElement("canvas"), { width: Math.ceil(WIDE * tex), height: Math.ceil(TALL * tex) });
  const k = c.getContext("2d");
  if (!k) return c;
  k.scale(tex * z, tex * z);
  k.fill(new Path2D(wordmark.path), "evenodd");
  const img = k.getImageData(0, 0, c.width, c.height);
  const cell = CELL * tex;
  for (let y = 0; y < c.height; y++)
    for (let x = 0; x < c.width; x++) {
      const i = (y * c.width + x) * 4;
      if (!img.data[i + 3]) continue;
      const lit = 1.05 - 0.75 * ((x / c.width) * 0.6 + (y / c.height) * 0.7);
      const on = lit > ((BAYER[((y / cell) | 0) % 8 * 8 + (((x / cell) | 0) % 8)] ?? 0) + 0.5) / 64;
      img.data.set(on ? [255, 67, 0, 255] : [0, 0, 0, 0], i);
    }
  k.putImageData(img, 0, 0);
  dithered.set(tex, c);
  return c;
}

/** Print the back's wordmark for `style` into `b`, already scaled to card units, at `tex` texture pixels a unit. */
export function backMark(b: CanvasRenderingContext2D, style: PassStyle, tex: number) {
  b.save();
  if (style === "adam" || style === "sf") {
    b.fillStyle = "#f00";
    mark(b);
  } else if (style === "rain") {
    b.drawImage(rainMark(tex), X, Y, WIDE, TALL);
  } else if (style === "sign") {
    b.fillStyle = "#fff";
    b.shadowColor = "rgba(255,255,255,.55)";
    b.shadowBlur = 18 * tex;
    mark(b);
    b.shadowBlur = 6 * tex;
    mark(b);
  } else if (style === "mclovin") {
    licence(b);
    // lettered as HAWAII is, with its hard shadow
    b.fillStyle = "#b9c4de";
    b.translate(2.2, 2);
    mark(b);
    b.translate(-2.2, -2);
    b.fillStyle = SEA;
    mark(b);
  } else if (style === "bunker") {
    const g = b.createRadialGradient(PASS.width / 2, Y + TALL + 30, 10, PASS.width / 2, Y + TALL + 30, 190);
    g.addColorStop(0, "rgba(255,24,0,.55)");
    g.addColorStop(1, "rgba(255,24,0,0)");
    b.fillStyle = g;
    b.fillRect(0, 0, PASS.width, PASS.height);
    b.fillStyle = "#F4D9B8";
    b.shadowColor = "rgba(255,40,0,.6)";
    b.shadowBlur = 10 * tex;
    mark(b);
  } else {
    b.fillStyle = "#fff";
    mark(b);
  }
  b.restore();
}
