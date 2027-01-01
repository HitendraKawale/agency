// The SF card: the Golden Gate Bridge (scenes/sf-scene.ts), painted, in front of the white wordmark, with the name in white on
// the water at the foot. Typing the name builds the bridge, and a whole name opens it to traffic. The pointer leans the
// view.
import { FRONT, type Words } from "./front";
import type { Kit } from "./gl";
import { sceneArt } from "./scene-art";
import { printName } from "./words";

export const sfWords = (c: CanvasRenderingContext2D, d: Words, font: string) => printName(c, d, font, { name: "#fff", role: "#fff", unnamed: 0.5, at: "foot" });

export const sfArt = (k: Kit) =>
  sceneArt(k, { width: FRONT.width * 0.6, height: FRONT.height * 0.6 }, async (width, height) => (await import("./scenes/sf-scene")).startSfScene(width, height));
