// The Rain card: our Glyph Rain (scenes/rain-scene.ts) living in the card, the name in white on the black at the top and the
// dithered orange BLANK letters piling up along the foot. Each letter of the name typed drops one more into the box, and a
// backspace takes the last away. They fall the way the card feels down, so they slide as the badge swings and jump when it is
// shaken. The pointer tilts the camera and moves the light.
import { FRONT, type Words } from "./front";
import type { Kit } from "./gl";
import { sceneArt } from "./scene-art";
import { printName } from "./words";

export const rainWords = (c: CanvasRenderingContext2D, d: Words, font: string) => printName(c, d, font, { name: "#fff", role: "#ff5a1f" });

export const rainArt = (k: Kit) =>
  sceneArt(k, { width: FRONT.width / 2, height: FRONT.height / 2 }, async (width, height) => {
    const { RAIN_LETTERS, startRainScene } = await import("./scenes/rain-scene");
    const scene = startRainScene(width, height);
    let settled = false;
    return {
      ...scene,
      // how alive the name is says how many letters have fallen; a still has them all, already at rest
      follow: (fill, still) => {
        scene.count((still ? 1 : fill) * RAIN_LETTERS);
        if (still && !settled) {
          settled = true;
          scene.settle();
        }
      },
      begin: () => {
        settled = false;
        scene.count(0);
      },
    };
  });
