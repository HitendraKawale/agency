// The front of a crew card, whichever one it is, drawn on a canvas. The 3D badge draws it as it moves; `drawStill` is the same card
// at rest, for Settings, the picker and wherever there is no badge.
import { PASS, type PassStyle } from "@/lib/crew/pass";
import { drawBlack, warmBlack } from "./black";
import { drawCar, loadCar, type CarAssets } from "./car";
import { drawHeat, STILL } from "./heat";

export type Front = {
  style: PassStyle;
  name: string;
  title: string;
  city: string;
  /** stands dimly where the name will go */
  unnamed: string;
  /** how alive the card is, 0 to 1 */
  fill: number;
  /** seconds, always going up */
  time: number;
  /** how far the badge has turned from facing you: the light on the black card moves with it */
  tilt?: number;
};

/** Every card is drawn at this size. */
export const FRONT = { width: PASS.width * 4, height: PASS.height * 4 } as const;

const at = (file: string) => `/platform/pass/${file}.webp`;
let car: CarAssets | null = null;
let carLoading: Promise<void> | undefined;
let lacquer: HTMLImageElement | null = null;
let lacquerLoading: Promise<void> | undefined;

/** The page's Geist, as a canvas wants it. */
const family = () => getComputedStyle(document.documentElement).getPropertyValue("--font-geist") || "sans-serif";

/** Fetch what a card needs before it is drawn. `live` also works out the black card's relief, which takes a moment. */
export async function readyFront(style: PassStyle, live: boolean): Promise<void> {
  const f = family();
  await Promise.all([
    ...[500, 600, 900].map((w) => document.fonts.load(`${w} 40px ${f}`).catch(() => null)),
    style === "car" ? (carLoading ??= loadCar({ car: at("car"), dark: at("car-dark"), hot: at("car-hot") }).then((a) => void (car = a), () => void (carLoading = undefined))) : null,
    style === "black"
      ? (lacquerLoading ??= (async () => {
          const image = new Image();
          image.src = at("black");
          await image.decode();
          lacquer = image;
        })().catch(() => void (lacquerLoading = undefined)))
      : null,
  ]);
  if (style === "black" && live) warmBlack();
}

/** Draw the front, as big as FRONT. True while it would like to be drawn again. */
export function drawFront(canvas: HTMLCanvasElement, d: Front, still = false): boolean {
  const c = canvas.getContext("2d");
  if (!c) return false;
  const font = family();
  if (d.style === "heat") return drawHeat(c, still ? { ...d, time: STILL } : d, { family: font, still });
  if (d.style === "black") return drawBlack(canvas, { ...d, font, still, picture: lacquer ?? undefined });
  if (car) return drawCar(c, car, still ? { ...d, time: 0 } : d, font) && !still;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = PASS.ground;
  c.fillRect(0, 0, canvas.width, canvas.height);
  return false;
}

let bench: HTMLCanvasElement | undefined;
/** Draw a card at rest into a canvas of any size. They all go through one full-sized canvas, so a page of them stays cheap. */
export function drawStill(into: HTMLCanvasElement, d: Omit<Front, "time" | "tilt">) {
  const c = into.getContext("2d");
  if (!c) return;
  bench ??= Object.assign(document.createElement("canvas"), FRONT);
  drawFront(bench, { ...d, time: 0 }, true);
  c.imageSmoothingQuality = "high";
  c.drawImage(bench, 0, 0, into.width, into.height);
}
