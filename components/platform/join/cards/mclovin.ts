// The McLovin card: the Hawaii licence from Superbad (2007), its parts stacked to stand upright. Everything printed is the
// film prop's, measured from a picture of one: the lettering, the numbers, the rainbow, the photograph (mclovin-photo.webp,
// see CREDITS.md). Where it says McLOVIN it says your name instead, and you sign it; what you do is its class and your city
// its address. Typing prints the card from the top down; turning the badge runs the light along its foil.
import { PASS } from "@/lib/crew/pass";
import { FRONT, type Words } from "./front";
import { bitmap, type Art, type Kit } from "./gl";
import { EDGE } from "./words";

const { width: W, height: H } = PASS;
const RIGHT = W - EDGE;
const INK = "#0e0e10";
const TYPE = "#333133";
export const SEA = "#37508a";
export const PAPER = "#fefefe";
/** The licence is set in Arial, whatever the page is in. */
const face = (weight: number, size: number) => `${weight} ${size}px Arial, Helvetica, sans-serif`;
const PHOTO = { x: EDGE, y: 100, w: 128, h: 146 } as const;
const COL = PHOTO.x + PHOTO.w + 10;
/** The prop's rainbow from its top edge to its foot, one colour every five hundredths, read off the picture. */
const RAINBOW = ["#fef3ef", "#fddccf", "#faad91", "#f58963", "#fb814e", "#f49f42", "#e7c04b", "#bcc44a", "#7bb956", "#3db06f", "#16ab8d", "#17a7b0", "#169dcc", "#1780c1", "#2e67ae", "#4356a2", "#5051a1", "#6764a9", "#918cc2", "#c1bdde", "#f3f2fa"] as const;

const SIGNATURE = "Mrs Saint Delafield";
let pen: Promise<unknown> | undefined;
/** The signature's hand, fetched only for this card. Without it the name is signed in the page's own face. */
export const readyPen = () =>
  (pen ??= new FontFace(SIGNATURE, "url(/platform/pass/signature.woff2)")
    .load()
    .then((f) => document.fonts.add(f))
    .catch(() => (pen = undefined)));

/** Print `text` with its left edge at x, as large as `most` and never wider than `wide`. */
function fit(c: CanvasRenderingContext2D, text: string, x: number, y: number, set: (size: number) => string, most: number, wide: number) {
  c.font = set(100);
  c.font = set(Math.min(most, (wide / Math.max(1, c.measureText(text).width)) * 100));
  c.fillText(text, x, y);
}

/* ---- what the name says ---- */

export function mclovinWords(c: CanvasRenderingContext2D, d: Words, font: string) {
  const [name, title, city] = [d.name.trim(), d.title.trim(), d.city.trim()];
  const bold = (size: number) => face(900, size);
  c.textBaseline = "alphabetic";
  c.textAlign = "left";
  c.letterSpacing = "0px";
  c.fillStyle = INK;
  c.globalAlpha = name ? 1 : 0.3;
  // as the prop has it: McLOVIN
  fit(c, (name || d.unnamed).toUpperCase().replace(/\bMC(?=[A-Z])/g, "Mc"), EDGE, 309, bold, 29, RIGHT - EDGE);
  c.globalAlpha = 1;
  // the prop is a class 3; you are whatever you do
  fit(c, title.toUpperCase() || (name && "3"), COL, 246, bold, 11, RIGHT - COL);
  if (!name) return;
  fit(c, "892 MOMONA ST", EDGE, 327, bold, 13, RIGHT - EDGE);
  fit(c, `${(city || "Honolulu").toUpperCase()}, HI  96820`, EDGE, 343, bold, 13, RIGHT - EDGE);
  c.save();
  c.translate(EDGE + 6, 397);
  c.rotate(-0.06);
  fit(c, name, 0, 0, (size) => `${size}px "${SIGNATURE}", ${font}`, 58, 236);
  c.restore();
}

/* ---- what is printed on every one ---- */

/** HAWAII as the prop letters it, in a box 660 by 140: each letter's outline, and where it starts. */
function hawaii() {
  const a = "M32 0H83L115 140H74L70 117H45L41 140H0ZM57 34L66 88H49Z";
  const i = "M0 0H44V140H0Z";
  const outlines = [
    [0, "M0 0H38V54H58V0H96V140H58V87H38V140H0Z"],
    [118, a],
    [236, "M0 0H42L51 84L64 0H104L117 84L126 0H168L142 140H96L84 66L72 140H26Z"],
    [412, a],
    [546, i],
    [616, i],
  ] as const;
  const whole = new Path2D();
  for (const [x, d] of outlines) whole.addPath(new Path2D(d), { e: x });
  return whole;
}

/** The laminate and, with the photograph, everything printed on it. */
function sheet(photo: ImageBitmap | null) {
  const canvas = Object.assign(document.createElement("canvas"), FRONT);
  const c = canvas.getContext("2d");
  if (!c) return canvas;
  c.scale(FRONT.width / W, FRONT.height / H);
  c.fillStyle = PAPER;
  c.fillRect(0, 0, W, H);
  if (!photo) return canvas;

  // the rainbow comes out from behind the photograph and falls away to the right: the same colours down every column
  const tall = 62;
  const colours = c.createLinearGradient(0, 0, 0, tall);
  RAINBOW.forEach((colour, i) => colours.addColorStop(i / (RAINBOW.length - 1), colour));
  c.fillStyle = colours;
  const step = W / FRONT.width;
  for (let x = PHOTO.x + PHOTO.w - 2; x < W; x += step) {
    const t = (x - PHOTO.x - PHOTO.w) / (W - PHOTO.x - PHOTO.w);
    c.save();
    c.translate(x, 112 + 82 * t - 12 * t * t);
    c.fillRect(0, 0, step * 1.5, tall);
    c.restore();
  }

  c.save();
    const letters = hawaii();
  c.translate(EDGE, 46);
  c.scale(188 / 660, 36 / 140);
  c.fillStyle = "#15161c";
  c.translate(8, 7);
  c.fill(letters, "evenodd");
  c.fillStyle = SEA;
  c.translate(-8, -7);
  c.fill(letters, "evenodd");
  c.restore();
  c.textBaseline = "alphabetic";
  c.fillStyle = SEA;
  fit(c, "DRIVER", 215, 61, (s) => face(900, s), 17, RIGHT - 215);
  fit(c, "LICENSE", 215, 79, (s) => face(900, s), 17, RIGHT - 215);

  c.imageSmoothingQuality = "high";
  c.drawImage(photo, PHOTO.x, PHOTO.y, PHOTO.w, PHOTO.h);

  c.fillStyle = TYPE;
  const wide = RIGHT - COL;
  const row = (label: string, value: string, y: number, size: number) => {
    c.font = face(700, 8);
    c.fillText(label, COL, y);
    c.font = face(700, size);
    c.textAlign = "right";
    c.fillText(value, RIGHT, y);
    c.textAlign = "left";
  };
  row("NUMBER", "01 - 47 - 87441", 109, 12.4);
  row("DOB", "06/03/1981", 129, 18);
  row("EXP", "06/03/2008", 149, 18);
  const facts = [["HT", "5-10"], ["WT", "150"], ["HAIR", "BRO"], ["EYES", "BRO"], ["SEX", "M"], ["CTY", "0"], ["ISSUE DATE", "06/18/1998"], ["", ""], ["RESTR", "NONE"]] as const;
  facts.forEach(([label, value], i) => {
    const [x, y] = [COL + ((i % 3) * wide) / 2.75, 165 + Math.floor(i / 3) * 24];
    c.font = face(700, 7.4);
    c.fillText(label, x, y);
    c.font = face(700, 10);
    c.fillText(value, x, y + 10.5);
  });
  c.font = face(700, 7.4);
  c.fillText("CLASS", COL, 235);

  // the barcode: widths from a fixed run, so it is the same on every card
  c.fillStyle = INK;
  let x: number = PHOTO.x;
  let seed = 87441;
  const end = PHOTO.x + PHOTO.w;
  for (let on = true; x < end; on = !on) {
    seed = (seed * 16807) % 2147483647;
    const w = Math.min([0.9, 1.1, 2.1, 3.4][seed % 4] ?? 1, end - x);
    if (on) c.fillRect(x, 255, w, 22);
    x += w;
  }
  return canvas;
}

const FS = `#version 300 es
precision highp float; uniform sampler2D bare, print; uniform float fill, tilt; in vec2 uv; out vec4 o;
vec3 hue(float h){ return .5 + .5 * cos(6.2832 * (h + vec3(0., .33, .67))); }
float line(float d, float w){ float a = fwidth(d); return smoothstep(w + a, w, abs(d)); }
void main(){
  vec2 q = vec2(uv.x, 1. - uv.y);
  vec2 P = q * vec2(${W}., ${H}.);
  // the print head comes down the card, and the last of what it printed is still wet
  float head = mix(30., ${H + 24}., fill);
  float done = smoothstep(head, head - 16., P.y);
  vec3 col = mix(texture(bare, q).rgb, texture(print, q).rgb, done);
  // the laminate's foil: fine rays from the lower left. Flat on, the card is only its print; turned, the light runs across
  float turned = smoothstep(.02, .3, abs(tilt));
  vec2 r = P - vec2(-40., 470.);
  float far = length(r);
  float rays = line(fract(atan(-r.y, r.x) * 15.) - .5, .012) * smoothstep(60., 200., far);
  float run = P.x / ${W}. * .8 + P.y / ${H}. * .45 - .62 - tilt * 1.5;
  float lit = exp(-run * run * 22.) * turned;
  vec3 spectrum = hue(run * 1.7 + far * .0016);
  col = mix(col, spectrum, rays * lit * .6);
  col = mix(col, col * mix(vec3(1.), spectrum * 1.25, .5), lit * .28);
  o = vec4(col, 1.);
}`;

export async function mclovinArt(k: Kit, photo: string): Promise<Art | null> {
  const { gl, run } = k;
  const [card, picture] = await Promise.all([k.program(FS), bitmap(photo)]);
  if (!card) return null;
  const sheets = run(() => {
    gl.activeTexture(gl.TEXTURE0);
    const made = [sheet(null), sheet(picture)].map((from) => {
      const t = k.texture();
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, from);
      return t;
    });
    picture.close();
    gl.useProgram(card.p);
    gl.uniform1i(card.at("bare"), 0);
    gl.uniform1i(card.at("print"), 1);
    return made;
  });
  const [uFill, uTilt] = [card.at("fill"), card.at("tilt")];
  return {
    draw: ({ fill, tilt }) => {
      gl.useProgram(card.p);
      k.bind(sheets);
      gl.uniform1f(uFill, fill);
      gl.uniform1f(uTilt, tilt);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return false;
    },
    dispose: k.dispose,
  };
}
