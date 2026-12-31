"use client";

// The badge beside "You're in", or above it on a phone held upright: the 3D one from /join, hanging over the whole window so it can be
// grabbed and swung. Its size keeps it off the words, which have the left 60% (room.tsx). Going in
// pulls it up out of sight.
import { cn } from "@/lib/utils";
import type { BadgeFace } from "../join/badge";
import { PassFace } from "../join/pass";
import { useBadge } from "../join/use-badge";

/** `face` must keep its identity between renders (useMemo): a new one prints the card again. `label` names it to a screen reader. */
export default function ArrivalBadge({ face, label, going }: { face: BadgeFace; label: string; going: boolean }) {
  const { canvas, slot, flat } = useBadge(face);
  return (
    <div className={cn("absolute inset-x-0 top-0 h-dvh transition-transform duration-500 ease-[cubic-bezier(.6,0,.8,.3)] motion-reduce:transition-none", going && "-translate-y-full motion-reduce:translate-y-0")}>
      {!flat && <canvas ref={canvas} role="img" aria-label={label} className="absolute inset-0 size-full touch-pan-y" />}
      <div ref={slot} className="pointer-events-none absolute top-[21dvh] right-[8vw] aspect-[300/424] h-[min(60dvh,42vw,540px)] [@media(max-width:760px)_and_(min-height:501px)]:top-[min(84px,10dvh)] [@media(max-width:760px)_and_(min-height:501px)]:right-[calc(50vw-min(290px,40dvh)*0.354)] [@media(max-width:760px)_and_(min-height:501px)]:h-[min(290px,40dvh)]">
        {flat && <PassFace {...face} label={label} />}
      </div>
    </div>
  );
}
