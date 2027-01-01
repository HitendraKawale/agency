# Card picture credits

## The hands on the Adam card

`adam.webp`, `adam-cold.webp` and `adam-hot.webp` are renders of **"The Creation of Adam" by Loic Norgeot**
(https://sketchfab.com/3d-models/the-creation-of-adam-4d1727c7b83e4e6284bbadb63dbb537e), licensed under
[Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/).

Changes: the mesh was welded and subdivided three times to round it, and each hand was rendered on its own as shading and a
silhouette. The shading was then replaced by a depth map of it. The Adam card colours that, and moves and turns the hands.

The depth map was made with Apple's Depth Pro 2, size B (https://huggingface.co/apple/DepthPro2). Apple licenses that model for
non-commercial research only, so **decide whether this file may ship before it goes to production**. A depth map rendered from
the model of the hands itself would need no such licence.
`adam-cold.webp` and `adam-hot.webp` are stills of the finished picture. The model itself is not served.

## The car on the Car card

`car.webp`, `car-dark.webp` and `car-hot.webp` are renders of the car in `public/f1/model`, credited in the
`CREDITS.md` there.

## The bridge on the SF card

Modelled in code (`components/platform/join/cards/scenes/sf-scene.ts`); it uses no outside model or picture. The paint is an
anisotropic Kuwahara filter written after Maxime Heckel's article
(https://blog.maximeheckel.com/posts/on-crafting-painterly-shaders/) and the papers by Kyprianidis et al. that it explains.
`sf-water.webp` and `sf-bridge.webp` are stills of it.

## The scene cards: Rain, Sign and Bunker

These cards run three of our lab scenes, ported in the BLANK registry (compronents) from basement.studio's lab experiments:
Glyph Rain (34, "svg-rain"), Bunker Scene (32) and Neon Sign Scene (36). The Rain card's letters are cut from our own
wordmark and have no other source.

- `scenes/bunker.glb`: the bunker from basement.studio's lab experiment 32. The file states no licence.
- `scenes/neon-sign.glb`: the room and lightbox from basement.studio's lab experiment 36. The file states no licence.
- `scenes/potsdamer-platz-1k.hdr`: the "Potsdamer Platz" panorama as experiment 36 shipped it; Poly Haven publishes it as
  CC0.

In both models the original lettering is replaced by the BLANK wordmark when the scene loads. `rain-*.webp`, `sign-*.webp` and
`bunker-*.webp` are stills of the scenes as the cards frame them, rendered by the cards' own scene code.

## The licence on the McLovin card

`mclovin-photo.webp` is cut from a picture of the prop driving licence in **Superbad** (2007, Columbia Pictures) and shows the
actor Christopher Mintz-Plasse. We hold **no licence for it**, neither for the film still nor for the use of his face, so
**decide whether this file may ship before it goes to production**. Everything else on the card is drawn in code
(`components/platform/join/cards/mclovin.ts`). `mclovin-bare.webp` and `mclovin.webp` are stills of the finished picture.

`signature.woff2` is the Latin part of **Mrs Saint Delafield** from Google Fonts, under the SIL Open Font License 1.1.
