// The Sign card: our Neon Sign Scene (scenes/sign-scene.ts) living in the card, the lightbox in the upper part of a dark room and
// the name in white at the foot. The sign flickers on when the name is complete and goes dark again if it isn't. The pointer
// moves the camera, so the lantern moves with it.
import { FRONT } from "./front";
import type { Kit } from "./gl";
import { sceneArt, sceneWords } from "./scene-art";

export const signWords = sceneWords("foot");

export const signArt = (k: Kit) =>
  sceneArt(k, { width: FRONT.width / 2, height: FRONT.height / 2 }, async (width, height) => {
    const { startSignScene } = await import("./scenes/sign-scene");
    const scene = await startSignScene(width, height);
    let on = false;
    return {
      ...scene,
      // a still is lit if the card it shows is; a live card when the name is complete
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
