// The Bunker card: our Bunker Scene (scenes/bunker-scene.ts) living in the card, the building at night moved right so the whole
// BLANK sign is in front, the name in white at the foot. The hidden light flickers on when the name is complete, throwing red
// rays through the facade, and goes out if it isn't. The pointer moves the camera.
import { FRONT, type Words } from "./front";
import type { Kit } from "./gl";
import { sceneArt } from "./scene-art";
import { printName } from "./words";

export const bunkerWords = (c: CanvasRenderingContext2D, d: Words, font: string) => printName(c, d, font, { name: "#fff", role: "#F4D9B8", roleAt: "foot" });

export const bunkerArt = (k: Kit) =>
  sceneArt(k, { width: FRONT.width / 2, height: FRONT.height / 2 }, async (width, height) => {
    const { startBunkerScene } = await import("./scenes/bunker-scene");
    const scene = await startBunkerScene(width, height);
    let on = false;
    return {
      ...scene,
      follow: (fill, still) => {
        const lit = still ? fill >= 0.5 : fill >= 1;
        if (lit === on) return;
        on = lit;
        if (lit) scene.light(still);
        else scene.dark();
      },
      begin: () => {
        on = false;
        scene.dark();
      },
    };
  });
