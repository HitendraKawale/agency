// Vendored from Bakai Tolondu uulu's animated icons (bakai.me/lab, "Animated icons", Jul 2026),
// copied as published from the "code" button on 21 Dec 2026. Edit upstream, not here.
import { useId } from "react";

/* ── Line Up ──────────────────────────────────────────────────────────────────
   Phosphor `ChartLineUp`, FILL weight, 256 viewBox. Nav word: "Trends".

   THE GESTURE: the chart rewinds and redraws itself, and the arrowhead lands
   last. Draw-on is the family FAMILIES.md assigns to Chart Line*, and it is the
   honest one here: a trend line is a thing that gets PLOTTED. The axes never
   move — they are the frame the line is read against.

   WHY NOT THE OVERSHOOT THE BOARD ASKED FOR. The idea line said "arrowhead
   overshoots and settles", and the geometry forbids it: the bracket corner sits
   at (192,80) with its ink out to (200,72), and the frame's inner corner is
   (216,56). That is 11 units of room along the 45 deg axis — 1.7px at ship size,
   which is an overshoot nobody can see. Measured before it was designed around.

   WHY IT DIFFERS FROM PULSE, WHICH IS THE SAME ICON UNDERNEATH. Both are a
   framed polyline knocked out of a solid screen, so they had to be separated by
   mechanism or one of them would be filler. Pulse keeps its wire whole and runs
   a hole along it (a scan). This one takes the line away and puts it back (a
   plot). Different property, different read, and neither set of keyframes means
   anything on the other glyph.

   EVERYTHING IS A HOLE. Same construction as Pulse: a solid rounded rect with
   the drawing knocked out by an opposite winding, so the three parts are three
   black strokes inside a mask. Centrelines recovered from the source's own r8
   joins and caps:
     axes   (56,72) (56,184) (200,184)
     trend  (56,168) (104,120) (128,144) (192,80)   — every segment exactly 45 deg
     arrow  (144,80) (192,80) (192,128)             — two 48u arms
   Rasterised at 512px against the untouched source: ZERO pixels over 128.
   The trend line starts at (56,168), which is dead on the y-axis centreline and
   buried inside its 16u stroke — so the line grows OUT OF the axis instead of
   materialising next to it.

   THE RETRACT IS THE WIND-UP. Rest must be the finished chart, so the line
   cannot simply draw on from nothing; it leaves first. Leaving is the one place
   ease-in is correct, so the retract accelerates away.

   THE CURVES WERE MEASURED, NOT NAMED. The first build used the house pen curve
   (0.45,0,0.15,1) for the redraw and (0.25,0.9,0.3,1) for the landing, and the
   strip came back with FIVE dead segments — 140ms of the draw and 100ms of the
   landing were spent crawling the last 1% of the way. The cause is that both
   curves reach 99% at t=0.86 and t=0.72, so a quarter of the landing's window
   was never doing anything. Every curve here is now chosen by where it reaches
   99% and by its end slope, so the allotted time is time that moves:
     leave (0.45,0,0.9,0.35)   99% at 0.998, end slope 6.5
     draw  (0.3,0.35,0.4,0.9)  99% at 0.948, start 1.17, end 0.17
     land  (0.15,0.8,0.45,0.9) 99% at 0.946, start 5.33, end 0.18
   The draw keeps a pen's shape — accelerate in, decelerate out — but with live
   tails at both ends instead of dead ones.

   THE ARROWHEAD IS TWO ARMS, BOTH STARTING AT THE CORNER. Drawn as one path it
   would draw sideways INTO the corner the line just arrived at; as two paths
   sharing the tip it blooms outward from it, which is the same direction the
   line was travelling. The union is unchanged at rest: two round CAPS at (192,80)
   cover three quarters of the r8 disc there, and the quarter the original round
   JOIN added is the only one outside the two arms' rectangles — the other two
   quarters were already inside them.

   BEATS DO NOT OVERLAP. Arrow off (0-80ms), line off (80-265ms), a 25ms beat of
   bare axes, line on (290-680ms), arrow on (680-860ms). The beat was 50ms and
   the draw's start slope 0.71, and at ship size that read as THREE empty frames
   — the pause and the curve's slow lead-in compound, so they have to be judged
   together, not separately. 25ms plus a start slope of 1.17 puts 26 units of
   line on screen within 40ms of the turnaround. The arrow leaves first
   and lands last because it sits at the far end of the line: retracting the line
   through it, or landing it before the line arrives, both read as one muddle.
   Nothing is hidden at 0% or 100%, so rest is the source at both ends.  */

const LU_SCREEN = "M216,40H40A16,16,0,0,0,24,56V200a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V56A16,16,0,0,0,216,40Z";
const AXES = "M56,72L56,184L200,184";
const TREND = "M56,168L104,120L128,144L192,80";
/* both arms start AT the corner the line arrives at, so the head blooms out of
   the tip rather than drawing sideways into it */
const ARM_H = "M192,80L144,80";
const ARM_V = "M192,80L192,128";

const KNOCK = {
    fill: "none",
    stroke: "#000",
    strokeWidth: 16,
    strokeLinecap: "round",
    strokeLinejoin: "round",
} as const;

export function LineUpLive({ size = 16, className }: { size?: number; className?: string }) {
    const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
    const msk = `luChart-${uid}`;

    return (
        <svg width={size} height={size} viewBox="0 0 256 256" fill="currentColor" className={className}>
            <mask id={msk} maskUnits="userSpaceOnUse" x="0" y="0" width="256" height="256">
                <rect width="256" height="256" fill="#fff" />
                <path d={AXES} {...KNOCK} />
                {/* dasharray 1.04 with a 3-long gap: one dash covers the whole
                    path with 4% to spare, and the next repeat is parked far
                    enough away that hiding the line cannot bring its tail back
                    round onto the far end (TECHNIQUE #8) */}
                <path className="lu-trend" d={TREND} {...KNOCK} pathLength="1" strokeDasharray="1.04 3" />
                <path className="lu-arrow" d={ARM_H} {...KNOCK} pathLength="1" strokeDasharray="1.04 3" />
                <path className="lu-arrow" d={ARM_V} {...KNOCK} pathLength="1" strokeDasharray="1.04 3" />
            </mask>
            <path d={LU_SCREEN} mask={`url(#${msk})`} />
        </svg>
    );
}

export const LINEUP_CSS = `.lg-trendline .lu-trend, .lg-trendline .lu-arrow { stroke-dashoffset: 0; }

/* 0.86s. Offset toward +1 erases from the END, so one monotonic ramp
   0 -> hidden -> 0 retracts each stroke into its own origin and then grows it
   back out of it. 1.12 clears the dash past the path start; the 3-long gap keeps
   the pattern's next repeat from wrapping a stub onto the far end. */
@keyframes lg-trend-line {
  0%     { stroke-dashoffset: 0; }
  9.302% { stroke-dashoffset: 0;    animation-timing-function: cubic-bezier(0.45,0,0.9,0.35); }
  30.814%{ stroke-dashoffset: 1.12; }
  33.721%{ stroke-dashoffset: 1.12; animation-timing-function: cubic-bezier(0.3,0.35,0.4,0.9); }
  79.07% { stroke-dashoffset: 0; }
  100%   { stroke-dashoffset: 0; }
}

@keyframes lg-trend-arrow {
  0%     { stroke-dashoffset: 0;    animation-timing-function: cubic-bezier(0.45,0,0.9,0.35); }
  9.302% { stroke-dashoffset: 1.12; }
  79.07% { stroke-dashoffset: 1.12; animation-timing-function: cubic-bezier(0.15,0.8,0.45,0.9); }
  100%   { stroke-dashoffset: 0; }
}
`;
