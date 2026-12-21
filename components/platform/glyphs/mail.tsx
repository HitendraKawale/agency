// Vendored from Bakai Tolondu uulu's animated icons (bakai.me/lab, "Animated icons", Jul 2026),
// copied as published from the "code" button on 21 Dec 2026. Edit upstream, not here.
import { useId } from "react";

type P = { size?: number; className?: string };

// Mail glyph, rebuilt from Bakai's Figma prep on the "svg building" canvas
// (file 41t3L23xwUsiE4CPRBYe6M, frame "Mail Envelope Open & Closed" 1414:21).
// STATE 1 (left) = the ORIGINAL closed envelope (rounded square + the downward V).
// STATE 2 (right) = his OPEN envelope — the flap up as a tent with its apex at
// (68,17), a V still sitting under it, and a letter standing out of the pocket.
// The letter is now ONE upright sheet with writing on it, not his two tilted
// panels — see ML_LETTER for the geometry and why those two numbers are forced.
//
// WHAT THE PARTS ACTUALLY ARE (Bakai, and it is the whole design):
//   "the checkmark type thing in the middle, that is the thing that should go up
//    and open, and the same line under should stay there as inside — think about
//    an envelope."
//
// So the V you see on the closed envelope is the FLAP, lying bent over the front.
// Underneath it, in the same place, is the envelope's own inside edge. On hover the
// flap unbends and swings up over its hinge into his tent; the inside edge does not
// move at all, and is what you are left looking at under the open flap. The letter
// comes up out of the pocket, drops back, and the flap bends down onto it again.
//
// That means FOUR parts, and only two of them ever move:
//   • ML_BODY   — the walls and floor. Static.
//   • ML_BEND   — the inside edge. Static. This is the line that "stays there".
//   • .ml-flap  — the flap. Morphs between the V and his tent.
//   • .ml-fold  — the flap's far edge, i.e. the closed envelope's top edge. As the
//     flap swings up, this edge turns edge-on to us and foreshortens away into the
//     hinge (scaleY about the hinge line). It is not translated and not faded — it
//     is the same rotation the flap is doing, seen on its other side. Together they
//     read as one piece of card turning, which is what the two previous passes got
//     wrong: they moved two edges in opposite directions, which reads as a shutter.
//
// The flap is a true VECTOR MORPH (Josh Puckett's "Morphing icons", same as
// BookGlyph): the V and the tent are authored with an identical command structure
// (M + 4 C) so Chrome interpolates point-for-point, and the V's tip at (69,62)
// travels over the hinge to his apex at (68,17). No transform fake, no crossfade,
// no opacity anywhere in this file.
//
// REST is state 1: body + top edge is the source outline exactly, and the flap sits
// on the inside edge where the two coincide, which is what a bent flap looks like.
// The letter is parked below the bend and clipped away by it, so at rest it is not
// on screen; on hover it rises OUT from inside, the inverse of TrashLive's bits
// being swallowed at the bin's mouth.
//
// Keyframes use the `lg-` prefix so the icon-lab driver picks them up; base rules
// live here; the [data-go] trigger map lives in IconLab.tsx. All motion is 2D.

/* the walls and floor — the source's own segments, running between THE HINGE at each
   side: (30.5591,43) and (107.4428,43.0053), the points where the checkmark meets
   the frame. Never moves. */
const ML_BODY =
    "M30.5591 43 C29.3423 47.004 29.229 52.3164 29.063 60.0976 C28.979 64.0404 28.979 67.9596 29.0631 71.9024 C29.3246 84.1648 29.4553 90.2956 33.9798 94.8376 C38.5043 99.3792 44.8013 99.5372 57.3953 99.8536 C65.1572 100.049 72.8428 100.049 80.6048 99.8536 C93.1988 99.5372 99.4956 99.3792 104.02 94.8376 C108.545 90.2956 108.676 84.1648 108.937 71.9024 C109.021 67.9596 109.021 64.0404 108.937 60.0976 C108.7714 52.3198 108.6582 47.0087 107.4428 43.0053";

/* ── THE FLAP'S FAR EDGE. Both poses run hinge → hinge, so its two ends are PINNED
      where the checkmark meets the frame and it BENDS about them (Bakai: "the top
      side is not bending, it is just staying there and it is sharp — bend it from
      the origin, exactly where the checkmark meets the frame of the mail"). An
      earlier pass scaled it vertically about a point in the middle instead, which
      let both ends float inward off the wall and left two flat cut ends hanging.
      UP is the source's own corner-and-top-edge segments, verbatim, so body + fold
      at rest IS the source outline. DOWN is the inside edge's curve over the same
      two ends, so the far edge finishes lying exactly along it and is out of sight
      under it — the flap's far side gone inside the envelope, not faded away. ── */
const ML_FOLD_UP =
    "M107.443 43.0053 C106.742 40.6971 105.675 38.8236 104.02 37.1626 C99.4956 32.6209 93.1988 32.4627 80.6048 32.1463 C76.7238 32.0487 72.8619 32 69 32 C65.1381 31.9999 61.2763 32.0487 57.3953 32.1462 C44.8013 32.4626 38.5043 32.6208 33.9798 37.1626 C32.3264 38.8223 31.2598 40.6942 30.5591 43";
const ML_FOLD_DOWN =
    "M107.443 43.0053 C103.094 45.4491 98.7445 47.8928 94.3954 50.3366 C90.0463 52.7804 85.6971 55.2241 81.348 57.6679 C76.2508 60.556 72.6254 62 69 62 C65.3746 62 61.7493 60.556 56.6521 57.6679 C52.3033 55.2233 47.9544 52.7786 43.6056 50.334 C39.2568 47.8893 34.9079 45.4447 30.5591 43";
const ML_FOLD_WIND =
    "M107.443 43.0053 C106.943 40.4357 106.056 38.3248 104.549 36.438 C100.015 31.5121 93.6114 31.2108 80.5639 30.7426 C76.7498 30.4808 72.8749 30.35 69 30.35 C65.1251 30.3499 61.2503 30.4808 57.4362 30.7425 C44.3887 31.2108 37.9845 31.5121 33.4504 36.4382 C31.9452 38.3236 31.0592 40.4329 30.5591 43";
/* the inside edge. Static: this is the line that stays there under the open flap.
   It is the source V stopped at y=43 on each wall's centreline instead of running
   on to (29,42) / (109,42) — the trimmed 1.7u at each end lies inside the wall's own
   6-wide stroke, so the resting silhouette is unchanged, but it lets both this and
   the flap carry ROUND ends. That is what softens the mouth: once the flap is up,
   its end and this one meet as two rounded tips instead of two flat cuts crossing
   at an acute angle. Same curve as the flap's bent pose, so at rest they coincide. */
const ML_BEND =
    "M107.235 43 C98.6062 47.8893 89.9771 52.7786 81.348 57.6679 C76.2508 60.556 72.6254 62 69 62 C65.3746 62 61.7493 60.556 56.6521 57.6679 C48.023 52.7786 39.3938 47.8893 30.7647 43";

/* ── THE FLAP. Three poses, all M + 4 C with the same command structure. Bent: the
      source V, walked right-to-left, its two straight legs written as cubics with
      collinear controls (the same line) and its dip split at the midpoint so the
      tip has an anchor to travel with. Open: his tent, verbatim. ── */
const ML_FLAP_BENT =
    "M107.235 43 C98.6062 47.8893 89.9771 52.7786 81.348 57.6679 C76.2508 60.556 72.6254 62 69 62 C65.3746 62 61.7493 60.556 56.6521 57.6679 C48.023 52.7786 39.3938 47.8893 30.7647 43";
const ML_FLAP_OPEN =
    "M107.443 43.0053 C106.136 38.6992 104.521 37.5213 102.4 35.4 C93.9147 26.9147 78 17.4 68 17 C57.5 17.4 44.0853 26.9147 35.6 35.4 C33.4787 37.5213 31.8663 38.694 30.559 43";
/* 6% past bent, away from open — the flap presses a little deeper before it throws,
   and settles back through the same pose after it lands */
const ML_FLAP_WIND =
    "M107.223 42.9997 C98.1544 48.4407 89.1044 53.694 80.0849 59.004 C75.191 62.5745 72.3029 64.676 69.06 64.7 C65.8471 64.676 62.8091 62.5745 57.9152 59.004 C48.8957 53.694 39.8455 48.441 30.777 43";

/* ── THE LETTER. One sheet, upright, with writing on it — replacing the two tilted
      panels that used to share a crease (Bakai: "i just want one vertical with some
      text inside it"). Drawn at his lighter weight, 4 against the body's 6, so it
      reads as paper rather than as more envelope.

      x50-88, top y36. Both numbers are solved against the two curves that bound it,
      and they trade against each other — wider means it has to sit lower to stay
      under the flap, which costs visible height:
        · the OPEN FLAP is a tent running (30,43) to the apex (68,17) to (107,43),
          and what has to clear is INK, not centrelines: the flap carries a 6-wide
          stroke and the sheet a 4-wide one. At x50 the flap's ink reaches y32.3, so
          a sheet whose top ink starts at y34 clears it by 1.7. Going 42 wide put
          that clearance at 0.3, i.e. touching, and the top corners grazed the flap.
        · the POCKET CLIP follows the bend, which is shallowest across the sheet's
          width at y51.6. Parked 30 lower its top sits at y64, below that everywhere,
          so at rest it is not on screen at all — no opacity, just out of sight
          inside the envelope, exactly as before. ── */
const ML_LETTER =
    "M55,36H83A5,5,0,0,1,88,41V99A5,5,0,0,1,83,104H55A5,5,0,0,1,50,99V41A5,5,0,0,1,55,36Z";
/* three lines of writing. The first two clear the bend outright; the third sits
   right on it, so it is cut by the envelope's own edge and reads as the text
   carrying on down inside. Ragged lengths, because even lines read as a grid. */
const ML_TEXT = ["M57,45H81", "M57,53H81", "M57,61H71"];

export function MailLive({ size = 16, className }: P) {
    // per-instance clip ids so two mail icons on one page don't share a pocket
    const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
    const pocket = `mlPocket-${uid}`;
    return (
        <svg
            width={size}
            height={size}
            viewBox="21 18 96 96"
            fill="none"
            stroke="currentColor"
            strokeWidth="6"
            /* BUTT caps, matching his export exactly — every path in his frame
               carries stroke-linejoin="round" and NO stroke-linecap, i.e. the
               default. It matters: the bend's two ends sit a unit outside the
               body's centreline, so a ROUND cap there pushes a visible nub out past
               the left and right walls (Bakai: "this weird thing on right and left
               that is pulling out"). Butt ends them flush, buried inside the body's
               own stroke, and lets body and fold butt together seamlessly. */
            strokeLinecap="butt"
            strokeLinejoin="round"
            overflow="visible"
            className={className}
        >
            <defs>
                {/* keep only what is ABOVE the bend — its lower edge traces the
                    bend's own curve, so the letter is swallowed the moment it drops
                    below and emerges by rising past it */}
                <clipPath id={pocket}>
                    <path d="M11 4H127V42L109 42L81.348 57.6679C71.1536 63.444 66.8464 63.444 56.6521 57.6679L29 42L11 42Z" />
                </clipPath>
            </defs>

            {/* the letter — parked below the bend at rest (clipped away), rises OUT
                on hover. Drawn first so the envelope's strokes read in front of it
                and its cut bottom edge tucks under the bend. */}
            <g clipPath={`url(#${pocket})`}>
                <g className="ml-lift" strokeWidth="4">
                    <path d={ML_LETTER} strokeLinejoin="round" />
                    {ML_TEXT.map((d) => (
                        <path key={d} d={d} strokeWidth="3.5" strokeLinecap="round" />
                    ))}
                </g>
            </g>

            {/* walls and floor — static. Round ends so the shoulder where the fold
                meets them has no antialiased hairline seam, and so the wall reads as
                a rounded tip once the flap is up. */}
            <path strokeLinecap="round" d={ML_BODY} />
            {/* the flap's far edge: bends about the hinge and lays down inside */}
            <path className="ml-fold" strokeLinecap="round" d={ML_FOLD_UP} />
            {/* the inside edge — static, the line that stays there */}
            <path strokeLinecap="round" d={ML_BEND} />
            {/* the flap — bent over the front at rest, swings up into his tent.
                ROUND caps, so that once it is open the joint where it meets the wall
                is a rounded corner rather than two strokes cut off against each
                other (Bakai: "the sides are sharp when it is opened, make them
                round"). It can afford them because it stops SHORT of the bend's own
                ends, at y=43 on the wall's centreline — a round cap there is
                swallowed whole by the body's 6-wide stroke, so it adds nothing at
                rest. The bend keeps butt ends, which is what kept the nubs away. */}
            <path className="ml-flap" strokeLinecap="round" d={ML_FLAP_BENT} />
        </svg>
    );
}

export const MAIL_CSS = `
/* the letter is parked below the bend at rest — stated here, not only in the 0%
   frame, because at rest no animation is attached */
.ml-lift { transform: translateY(30px); }

/* THE FLAP swings up over the hinge: the V's tip at (69,62) travels to his apex at
   (68,17), every point tweening to its opposite number. ease-in-out both ways (a
   shape moving on screen), a 6% wind-up loading the throw, and on the way back it
   comes down toward the viewer and settles through the same pose — a flap bending
   shut, not a shape rewinding. Last frame is the rest picture exactly. */
@keyframes lg-mail-flap {
  0%   { d: path("${ML_FLAP_BENT}"); animation-timing-function: cubic-bezier(0.4,0,0.65,1); }
  6%   { d: path("${ML_FLAP_WIND}"); animation-timing-function: cubic-bezier(0.22,0.85,0.3,1); }
  30%  { d: path("${ML_FLAP_OPEN}"); animation-timing-function: linear; }
  66%  { d: path("${ML_FLAP_OPEN}"); animation-timing-function: cubic-bezier(0.5,0,0.72,0.5); }
  90%  { d: path("${ML_FLAP_WIND}"); animation-timing-function: cubic-bezier(0.3,0,0.4,1); }
  100% { d: path("${ML_FLAP_BENT}"); }
}
/* the flap's far edge, on the SAME clock and the same curves as the flap itself: it
   BENDS about the hinge — both ends pinned where the checkmark meets the frame,
   the middle swinging down from the top edge onto the inside edge, where it comes
   to rest along that line and is out of sight beneath it. The two edges pivot on
   the same two points at the same time, which is one piece of card turning. */
@keyframes lg-mail-fold {
  0%   { d: path("${ML_FOLD_UP}");   animation-timing-function: cubic-bezier(0.4,0,0.65,1); }
  6%   { d: path("${ML_FOLD_WIND}"); animation-timing-function: cubic-bezier(0.22,0.85,0.3,1); }
  30%  { d: path("${ML_FOLD_DOWN}"); animation-timing-function: linear; }
  66%  { d: path("${ML_FOLD_DOWN}"); animation-timing-function: cubic-bezier(0.5,0,0.72,0.5); }
  90%  { d: path("${ML_FOLD_WIND}"); animation-timing-function: cubic-bezier(0.3,0,0.4,1); }
  100% { d: path("${ML_FOLD_UP}"); }
}
/* the letter waits for the flap to clear the bend, rises out (the clip makes it
   emerge from behind the V), stands a beat, then drops back inside under gravity —
   and is fully swallowed before the flap starts coming down on it. */
@keyframes lg-mail-lift {
  0%   { transform: translateY(30px); }
  24%  { transform: translateY(30px); animation-timing-function: cubic-bezier(0.25,0.9,0.3,1); }
  44%  { transform: translateY(0px);  animation-timing-function: linear; }
  56%  { transform: translateY(0px);  animation-timing-function: cubic-bezier(0.55,0,0.9,0.45); }
  66%  { transform: translateY(30px); }
  100% { transform: translateY(30px); }
}
`;
