// Vendored from Bakai Tolondu uulu's animated icons (bakai.me/lab, "Animated icons", Jul 2026),
// copied as published from the "code" button on 21 Dec 2026. Edit upstream, not here.
import { useId } from "react";

/* ── Receipt ──────────────────────────────────────────────────────────────────
   Phosphor `Receipt`, FILL weight, 256 viewBox. One compound path: a rounded
   slab with a sawtooth bottom and two text lines knocked out of it.

     ink      x24-232  y40 → y215.15
     lines    x80-176  y96-112 and y128-144
     sawtooth peaks x64,128,192 @ y200.94 · valleys @ y215.15 · depth 14.21

   THE VERB (Bakai's): the printer is ABOVE. The paper is TORN — you see it
   separate along a jagged line — the sheet drops away, and THE CUT ITSELF
   THEN TRAVELS DOWN as more paper feeds out of the slot.

   That last part is the whole thing. The next receipt is not a second sheet
   sliding in over the top: it is the SAME paper, still in the machine, coming
   out through the tear line. So what you watch is the jagged edge descending
   and the receipt growing behind it, which is what a printer actually does.

   THE TEAR LINE IS THE ICON'S OWN SAWTOOTH, MOVED UP — command for command,
   translated so its peaks land on y56, which is where the source's top corner
   arcs end (`A16,16,0,0,0,24,56`). A real point in the file, not a chosen
   height. It reads as this object tearing because the edge it leaves behind is
   the edge the glyph already ends with: on real paper the tear you make now IS
   the jagged bottom of the next one. Never draw a zigzag for this. Move the
   one that is already in the file.

     tear line  = source sawtooth − 144.94  (peaks y56, valleys y70.21)
     feed park  = source sawtooth − 128.94  (peaks y72, valleys y86.21)

   The 16 between them is the overlap, and 16 is the source's own corner
   radius. Same fill, so it is invisible, and it makes a butted-edge hairline
   structurally impossible: every pixel on either cut is already painted to
   full coverage by the other piece. It has to clear the 7 of pull as well — at
   an 8 overlap the pull left under a third of a pixel and the two antialiased
   edges showed through as a zigzag BEFORE the tear had happened.

   THE PAPER IS RIGID, SO EVERYTHING ON IT TRAVELS. An earlier build held the
   paper still and moved only a cut across it, which reveals the receipt from
   the top down but leaves the printed lines STATIONARY, appearing in place as
   the edge passes them. That is wrong physics and it reads wrong: paper coming
   out of a machine carries its printing with it. So the paper is the source
   path translating DOWN through a fixed slot, lines and all. The lower line
   clears the slot first, because it is further down the roll.

   THE SLOT IS THE SOURCE'S OWN TOP EDGE, verbatim commands and both r16 corner
   arcs, then run out past the walls (x−40 to x296) so the clip only ever
   shapes the TOP. The paper's walls and torn edge are left alone. That matters:
   clipping a shape along an edge it also draws lands the edge at coverage a²
   instead of a — an earlier version clipped the paper to the whole silhouette
   and measured 652px at max 89 on the final frame with no fix available inside
   that construction. Cut horizontally only, and the outline stays the path's.

   128.94 = 200.94 − 72: from the parked sawtooth to the resting one. The paper
   lands on identity, so its bottom edge, walls and both holes are the source's
   own geometry at the end, not a clip's.

   TWO KNOWN, MEASURED IMPERFECTIONS, BOTH INHERENT TO PAPER LEAVING A SLOT:
     · Each line straddles the top edge as it emerges and notches it for 40ms
       and 45ms respectively (measured by stepping currentTime and reading the
       live matrix). Under the 80ms blind-window threshold, so it reads as a
       transient rather than a gap. It cannot be designed out: a full-length
       feed must bring the lines through the slot, and the only alternative —
       hiding the crossing under a solid lip — makes them materialise in the
       middle of the ink instead, which is worse.
     · The final frame's top edge is clip-produced where the resting glyph's is
       path-produced: identical geometry, different rasterizer path, 186px at
       max 78 on that one row. Well under this board's 641px/93 noise floor,
       and it never reaches the user — rest and repeat-hover both measure 0.

   The torn sheet clears the box at 216 (its top edge y40 against 256) plus 8
   of margin = 224.

   REST IS THE UNTOUCHED SOURCE PATH, UNCUT. The sheet that tears away is the
   whole Phosphor `d` with nothing done to it; the tear cutter and the paper
   behind it are both `visibility: hidden`. The jagged top does not fade in: at
   2%, while the sheet is still exactly at zero, both flip on IN THE SAME
   HUNDREDTH OF A PERCENT. The paper shows down to the parked cut (peaks y72),
   the sheet is cut above the tear line (peaks y56), so the paper covers
   precisely what the cutter removes plus the 16 of overlap and the union does
   not change — a hard swap at a provably covered instant, which needs no
   matched structure and lets every source arc stay verbatim.

   THE TWO MOVE DIFFERENTLY, AND THAT IS THE POINT. The torn sheet is RELEASED:
   gravity, accelerating, turning at a constant rate because nothing torques an
   object in flight, hanging from (232,40) — the corner the rip reaches last.
   The cut is MOTOR-DRIVEN: it eases and stops dead, no overshoot, because a
   paper feed does not bounce.

   The svg CLIPS (computed `overflow:hidden`; .ic-figure itself never clips),
   so off-frame is genuinely gone. Nothing in this glyph fades.

   THE TEAR IS SEQUENTIAL AND OWNS THE FIRST THIRD OF THE CLOCK. Both halves
   take up the slack together, strain, and then the rip RUNS ACROSS from the far
   corner before the last of it gives and the paper recoils. A tear where the
   whole line parts at once reads as the sheet popping off. 1.3s, one clock.  */

const RECEIPT =
    "M216,40H40A16,16,0,0,0,24,56V208a8,8,0,0,0,11.58,7.15L64,200.94l28.42,14.21a8,8,0,0,0,7.16,0L128,200.94l28.42,14.21a8,8,0,0,0,7.16,0L192,200.94l28.42,14.21A8,8,0,0,0,232,208V56A16,16,0,0,0,216,40ZM176,144H80a8,8,0,0,1,0-16h96a8,8,0,0,1,0,16Zm0-32H80a8,8,0,0,1,0-16h96a8,8,0,0,1,0,16Z";

/* The paper still on the roll: the receipt's own walls and torn bottom edge and
   printed lines, running up out of the frame because there is more of it inside
   the machine. It comes DOWN as one rigid piece, so the lines travel with it.
   In its landed position every number here is the source's own, which is what
   makes the last frame the source path exactly. */
const PAPER =
    "M24,-400V208a8,8,0,0,0,11.58,7.15L64,200.94l28.42,14.21a8,8,0,0,0,7.16,0L128,200.94l28.42,14.21a8,8,0,0,0,7.16,0L192,200.94l28.42,14.21A8,8,0,0,0,232,208V-400ZM176,144H80a8,8,0,0,1,0-16h96a8,8,0,0,1,0,16Zm0-32H80a8,8,0,0,1,0-16h96a8,8,0,0,1,0,16Z";

/* the slot it comes out of: the source's own top edge and both corner arcs,
   verbatim, then run out past the walls so the clip only ever shapes the TOP.
   The paper's own walls and torn edge are left alone — a clip that trims an
   edge the shape also draws lands it at coverage a-squared. */
const RC_SLOT =
    "M216,40H40A16,16,0,0,0,24,56H-40V400H296V56H232A16,16,0,0,0,216,40Z";

/* everything ABOVE the tear line, closed off the top of the box. Black inside
   the torn sheet's mask, so it loses its straight top and gains the jagged one.
   Rides the sheet, so the torn edge travels with it. */
const TEAR_CUT =
    "M24,63.06a8,8,0,0,0,11.58,7.15L64,56l28.42,14.21a8,8,0,0,0,7.16,0L128,56l28.42,14.21a8,8,0,0,0,7.16,0L192,56l28.42,14.21A8,8,0,0,0,232,63.06V-96H24Z";

export function ReceiptLive({ size = 16, className }: { size?: number; className?: string }) {
    const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
    const msk = `rcCut-${uid}`;
    const clp = `rcSlot-${uid}`;

    return (
        <svg width={size} height={size} viewBox="0 0 256 256" fill="currentColor" className={className}>
            <mask id={msk} maskUnits="userSpaceOnUse" x="-64" y="-96" width="384" height="384">
                <rect x="-64" y="-96" width="384" height="384" fill="#fff" />
                {/* gated off at rest, so the resting sheet is the uncut source */}
                <path className="rc-cut" d={TEAR_CUT} fill="#000" />
            </mask>
            <clipPath id={clp}>
                <path d={RC_SLOT} />
            </clipPath>

            {/* the paper feeding out of the machine, lines and all. The tension
                group is separate from the travel because the load, the recoil
                and the feed are three different timing functions on one axis,
                and one transform gets one timing function per segment. */}
            <g className="rc-slot" clipPath={`url(#${clp})`}>
                <g className="rc-tense">
                    <g className="rc-feed">
                        <path d={PAPER} />
                    </g>
                </g>
            </g>

            {/* the sheet you tear off */}
            <g className="rc-fall">
                <g className="rc-rip" mask={`url(#${msk})`}>
                    <path d={RECEIPT} />
                </g>
            </g>
        </svg>
    );
}

export const RECEIPT_CSS = `.lg-receipt .rc-fall, .lg-receipt .rc-rip, .lg-receipt .rc-feed, .lg-receipt .rc-tense { transform-box: view-box; }
.lg-receipt .rc-fall, .lg-receipt .rc-feed, .lg-receipt .rc-tense { transform-origin: 0 0; }
/* the corner the sheet is still attached by when the rip reaches the far side */
.lg-receipt .rc-rip { transform-origin: 232px 40px; }

/* REST, said out loud in base rules: at rest no animation is attached, so a 0%
   keyframe is never reached (TECHNIQUE #2). Uncut sheet, no tear, and the
   paper behind it gated off with its cut parked up at the tear line. */
.lg-receipt .rc-cut  { visibility: hidden; }
.lg-receipt .rc-slot  { visibility: hidden; }
.lg-receipt .rc-tense { transform: translateY(0px); }
.lg-receipt .rc-feed { transform: translateY(-128.94px); }

/* 1.3s clock. THE TEAR RUNS ACROSS — it does not let go all at once.

   A rip is sequential: it starts at one corner and zips to the other, and the
   sheet barely moves while it does. So the rotation gets its OWN BEAT before
   any falling. The sheet hangs from (232,40) and turns; every point to the left
   of that pivot drops by its distance times sin(theta), so the separation
   becomes visible wherever that drop exceeds the 16 of overlap — at
   x = 232 - 16/sin(theta). That front starts at the far left the instant theta
   passes 4.41 degrees and travels RIGHT as the angle opens: 4.5 deg puts it at
   x48, 6 at x79, 7 at x101, 9 at x130. The tear zipping across is not staged,
   it is what a rigid sheet hinged at one corner actually does; all the beat has
   to do is give it time. Roughly 170ms of it, against the 34ms it had when it
   read as popping off.

   ONE PIECE OF PAPER, SO BOTH HALVES LOAD TOGETHER: 12 units of slack taken up
   in lockstep, then a further 2 of creep while it holds. The whole receipt
   visibly draws taut, the perforation keeps its full 16 of overlap so no tear
   line shows before there is a tear, and the creep keeps the tension beat off
   the dead-frame list.

   THEN THE TENSION BLEEDS OFF AS THE TEAR CONSUMES IT (14 back to 8 while the
   rip runs), and when the last corner finally gives, the half still held SNAPS
   BACK: 13 units through an overshoot 5 past rest, decaying ~0.6 per swing onto
   zero. Nothing else in this icon can react to the rip, so that recoil is the
   only thing carrying its consequence.  */

@keyframes lg-receipt-cut {
  0%      { visibility: hidden; }
  2.69%   { visibility: hidden; }
  2.7%    { visibility: visible; }
  100%    { visibility: visible; }
}
@keyframes lg-receipt-slot {
  0%      { visibility: hidden; }
  2.69%   { visibility: hidden; }
  2.7%    { visibility: visible; }
  100%    { visibility: visible; }
}

/* the sheet: take up the slack, strain, keep pulling while the rip runs, then
   go. It barely travels during the tear — the turning is what tears it. */
@keyframes lg-receipt-fall {
  0%      { transform: translateY(0px); }
  2.7%    { transform: translateY(0px);   animation-timing-function: cubic-bezier(0.15,0.85,0.3,1); }
  11.5%   { transform: translateY(12px);  animation-timing-function: linear; }
  19%     { transform: translateY(14px);  animation-timing-function: linear; }
  32%     { transform: translateY(18px);  animation-timing-function: cubic-bezier(0.4,0,0.9,0.55); }
  36%     { transform: translateY(34px);  animation-timing-function: cubic-bezier(0.4,0,0.85,0.5); }
  78%     { transform: translateY(224px); }
  100%    { transform: translateY(224px); }
}

/* THE RIP, ZIPPING LEFT TO RIGHT. Quick to 4.5 degrees so the front appears at
   the far corner, then LINEAR while it runs across — a constant angular rate is
   what makes the front travel at a readable, decelerating pace — then it
   accelerates into the give, and runs linear once free because nothing torques
   an object in flight. */
@keyframes lg-receipt-rip {
  0%      { transform: rotate(0deg); }
  19%     { transform: rotate(0deg);    animation-timing-function: cubic-bezier(0.2,0.8,0.4,1); }
  23%     { transform: rotate(-4.5deg); animation-timing-function: linear; }
  32%     { transform: rotate(-9deg);   animation-timing-function: cubic-bezier(0.4,0,0.8,0.6); }
  36%     { transform: rotate(-14deg);  animation-timing-function: linear; }
  78%     { transform: rotate(-22deg); }
  100%    { transform: rotate(-22deg); }
}

/* the paper still in the machine: same load, tension bleeding off as the tear
   eats it, then the snap back when the last corner lets go */
@keyframes lg-receipt-tense {
  0%      { transform: translateY(0px); }
  2.7%    { transform: translateY(0px);   animation-timing-function: cubic-bezier(0.15,0.85,0.3,1); }
  11.5%   { transform: translateY(12px);  animation-timing-function: linear; }
  19%     { transform: translateY(14px);  animation-timing-function: cubic-bezier(0.4,0,0.6,1); }
  32%     { transform: translateY(8px);   animation-timing-function: cubic-bezier(0.1,0.9,0.2,1); }
  36%     { transform: translateY(-5px);  animation-timing-function: cubic-bezier(0.33,1,0.68,1); }
  41%     { transform: translateY(2px);   animation-timing-function: cubic-bezier(0.33,1,0.68,1); }
  46%     { transform: translateY(0px); }
  100%    { transform: translateY(0px); }
}

/* then the motor runs the paper out, easing to a dead stop on identity so its
   bottom edge, walls and both holes end as the source's own geometry */
@keyframes lg-receipt-feed {
  0%      { transform: translateY(-128.94px); }
  46%     { transform: translateY(-128.94px); animation-timing-function: cubic-bezier(0.25,0.4,0.3,1); }
  100%    { transform: translateY(0px); }
}
`;
