// The front of a crew card, whichever one it is: a picture (black.ts, car.ts, adam.ts, mclovin.ts, and the scene cards rain.ts, sign.ts,
// bunker.ts, sf.ts, which copy a running scene in), drawn by the graphics card, with the
// words printed over it. The 3D badge draws the picture itself, every frame (badge.ts). `drawStill` is the same card at rest,
// for Settings, the picker and wherever there is no badge.
import { PASS, sceneStyles, type PassStyle } from "@/lib/crew/pass";
import { adamArt, adamWords } from "./adam";
import { blackArt, blackWords } from "./black";
import { carArt, carWords } from "./car";
import { kit, type Art } from "./gl";
import { bunkerArt, bunkerWords } from "./bunker";
import { mclovinArt, mclovinWords, readyPen } from "./mclovin";
import { rainArt, rainWords } from "./rain";
import { sfArt, sfWords } from "./sf";
import { signArt, signWords } from "./sign";

export type Words = {
  name: string;
  title: string;
  city: string;
  /** stands dimly where the name will go */
  unnamed: string;
};
export type Front = Words & {
  style: PassStyle;
  /** how alive the card is, 0 to 1 */
  fill: number;
};

/** Every card is drawn at this size. */
export const FRONT = { width: PASS.width * 4, height: PASS.height * 4 } as const;

const at = (file: string) => `/platform/pass/${file}.webp`;
const loaded = new Map<string, Promise<HTMLImageElement>>();
function picture(file: string) {
  let p = loaded.get(file);
  if (!p) {
    p = (async () => {
      const i = new Image();
      i.src = at(file);
      await i.decode();
      return i;
    })();
    p.catch(() => loaded.delete(file));
    loaded.set(file, p);
  }
  return p;
}
/** Each card settled without its words, before its name and with it: a finished card at rest is only a picture. */
const stills: Record<PassStyle, readonly [string, string]> = { black: ["black", "black"], car: ["car-dark", "car-hot"], adam: ["adam-cold", "adam-hot"], rain: ["rain-empty", "rain-full"], sign: ["sign-dark", "sign-lit"], bunker: ["bunker-dark", "bunker-lit"], sf: ["sf-water", "sf-bridge"], mclovin: ["mclovin-bare", "mclovin"] };
export const stillOf = (style: PassStyle, fill: number) => picture(stills[style][fill >= 0.5 ? 1 : 0]);

/** The picture of a card in a WebGL2 context, or null where it can't be made. `after` as in gl.ts. */
export async function makeArt(gl: WebGL2RenderingContext, style: PassStyle, after?: () => void): Promise<Art | null> {
  const k = kit(gl, after);
  try {
    const made = { black: () => blackArt(k), car: () => carArt(k, at("car")), adam: () => adamArt(k, at("adam")), rain: () => rainArt(k), sign: () => signArt(k), bunker: () => bunkerArt(k), sf: () => sfArt(k), mclovin: () => mclovinArt(k, at("mclovin-photo")) };
    const art = await made[style]();
    if (!art) k.dispose();
    return art;
  } catch {
    k.dispose();
    return null;
  }
}

/** The page's Geist, as a canvas wants it. */
export const family = () => getComputedStyle(document.documentElement).getPropertyValue("--font-geist") || "sans-serif";
/** The faces a card's words are set in, loaded. */
export const readyWords = (style?: PassStyle) => Promise.all([style === "mclovin" ? readyPen() : null, ...[500, 600].map((w) => document.fonts.load(`${w} 40px ${family()}`).catch(() => null))]);

const words = { black: blackWords, car: carWords, adam: adamWords, rain: rainWords, sign: signWords, bunker: bunkerWords, sf: sfWords, mclovin: mclovinWords };
/** The words alone, on nothing, over the whole of a canvas as big as FRONT. */
export function drawWords(c: CanvasRenderingContext2D, style: PassStyle, d: Words) {
  c.setTransform(FRONT.width / PASS.width, 0, 0, FRONT.height / PASS.height, 0, 0);
  words[style](c, d, family());
  c.globalAlpha = 1;
}

/* ---- at rest ---- */

/** One spare context for every still on the page that isn't finished yet, made when the first one asks. */
let spare: { canvas: HTMLCanvasElement; gl: WebGL2RenderingContext | null; arts: Map<PassStyle, Promise<Art | null>> } | undefined;
/** How to draw a card's picture there, or null. The canvas is shared, so draw and copy it in one go. */
async function developer(style: PassStyle): Promise<((fill: number) => HTMLCanvasElement) | null> {
  if (!spare) {
    const canvas = Object.assign(document.createElement("canvas"), FRONT);
    spare = { canvas, gl: canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false }), arts: new Map() };
    canvas.addEventListener("webglcontextlost", () => void (spare = undefined));
  }
  const { canvas, gl, arts } = spare;
  if (!gl) return null;
  const made = arts.get(style) ?? makeArt(gl, style);
  arts.set(style, made);
  const art = await made;
  if (!art || gl.isContextLost()) return null;
  return (fill) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, FRONT.width, FRONT.height);
    art.draw({ fill, time: 0, tilt: 0, still: true }, FRONT.width, FRONT.height);
    return canvas;
  };
}

let bench: HTMLCanvasElement | undefined;
/** Draw a card at rest into a canvas of any size, unless `stale` says it is no longer wanted by the time it can be. */
export async function drawStill(into: HTMLCanvasElement, d: Front, stale: () => boolean) {
  await readyWords(d.style);
  // a scene card always rests as its stills: a scene for every card on a page would be too much to run
  const develop = d.fill < 1 && !sceneStyles.includes(d.style) ? await developer(d.style) : null;
  const still = develop ? null : await stillOf(d.style, d.fill).catch(() => null);
  const c = into.getContext("2d");
  if (stale() || !c) return;
  bench ??= Object.assign(document.createElement("canvas"), FRONT);
  const b = bench.getContext("2d");
  if (!b) return;
  b.setTransform(1, 0, 0, 1, 0, 0);
  b.fillStyle = PASS.ground;
  b.fillRect(0, 0, FRONT.width, FRONT.height);
  const under = develop?.(d.fill) ?? still;
  if (under) b.drawImage(under, 0, 0, FRONT.width, FRONT.height);
  drawWords(b, d.style, d);
  c.imageSmoothingQuality = "high";
  c.drawImage(bench, 0, 0, into.width, into.height);
}
