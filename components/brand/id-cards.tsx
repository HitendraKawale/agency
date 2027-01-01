"use client";

// The crew's ID cards: the 3D badge from /join, hanging over a panel to grab, throw and turn over. The panel
// scrolls sideways, one card to a stop: a trackpad, a swipe, the arrows or the small cards under it all move
// that one scroll, and where it is says which card hangs. The badge stays in place (`sticky`) and spins as it
// changes. It runs only while the panel is near the screen, because it holds a WebGL context of its own.
// Without WebGL or motion the card hangs there flat.
import { useEffect, useMemo, useRef, useState } from "react";
import type { BadgeFace } from "@/components/platform/join/badge";
import { PassFace } from "@/components/platform/join/pass";
import { useBadge } from "@/components/platform/join/use-badge";
import { useStill } from "@/components/ui/use-still";
import { styleLabel, type PassStyle } from "@/lib/crew/pass";
import { cn } from "@/lib/utils";

const person = { name: "Aryan Kathawale", title: "Founder", city: "Mumbai" };
// the Formula 1 car in heat first; the Adam card is left out of this page on purpose
const cards = ["car", "bunker", "sign", "rain", "black"] as const satisfies readonly PassStyle[];
// px from one card to the next. The badge doesn't travel, so this is only how far you push: a wheel's notch
// (about 110) passes the halfway point and snaps on, where a stop as wide as the panel pulled it back.
const STOP = 200;

function Hanging({ style }: { style: PassStyle }) {
  const face = useMemo<BadgeFace>(() => ({ ...person, style, email: "blankinterfaces.com", issued: "2026-12-24", back: ["Software made in God's image."] }), [style]);
  const { canvas, slot, badge, flat } = useBadge(face);
  const hung = useRef(style);
  useEffect(() => {
    if (hung.current === style) return;
    hung.current = style;
    badge.current?.react("done");
  }, [style, badge]);
  return (
    <>
      {/* a finger scrolls, here as anywhere; only a mouse or a pen throws the card */}
      {!flat && <canvas ref={canvas} role="img" aria-label={`${styleLabel[style]} ID card on a strap`} className="absolute inset-0 size-full [touch-action:pan-x_pan-y]" />}
      <div className="pointer-events-none absolute inset-0 grid place-items-center pt-[9%] max-sm:pt-[22%]">
        <div ref={slot} className="aspect-[300/424] h-[80%] max-sm:h-[72%]">{flat && <PassFace {...face} />}</div>
      </div>
    </>
  );
}

const arrow = "grid size-9 cursor-pointer place-items-center rounded-md bg-raised text-ink-1 transition-[background-color,color,scale] duration-150 hover:bg-raised-hover hover:text-ink active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40";

export function IdCards() {
  const still = useStill();
  const [at, setAt] = useState(0);
  const [near, setNear] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const style = cards[at] ?? cards[0];

  useEffect(() => {
    if (!panel.current) return;
    const io = new IntersectionObserver(([e]) => setNear(!!e?.isIntersecting), { rootMargin: "50% 0px" });
    io.observe(panel.current);
    return () => io.disconnect();
  }, []);
  // on a phone the small cards scroll too, and follow
  useEffect(() => {
    const row = strip.current;
    const card = row?.children[at];
    if (!row || !(card instanceof HTMLElement)) return;
    row.scrollTo({ left: card.offsetLeft - (row.clientWidth - card.offsetWidth) / 2, behavior: still ? "instant" : "smooth" });
  }, [at, still]);

  const go = (i: number) => panel.current?.scrollTo({ left: i * STOP, behavior: still ? "instant" : "smooth" });

  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="relative">
        <div
          ref={panel}
          onScroll={(e) => setAt(Math.min(cards.length - 1, Math.max(0, Math.round(e.currentTarget.scrollLeft / STOP))))}
          className="flex h-[785px] snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-md bg-ground [scrollbar-width:none] max-lg:h-[640px] max-sm:h-[520px]"
        >
          {/* takes no room of its own, so the stops lie under it */}
          <div className="sticky left-0 z-10 -mr-[100%] h-full w-full shrink-0 overflow-hidden">{near && <Hanging style={style} />}</div>
          {cards.map((s, i) => <div key={s} className="h-full shrink-0 snap-start snap-always" style={{ width: i < cards.length - 1 ? STOP : "100%" }} />)}
        </div>
        <div className="absolute right-3 bottom-3 z-20 flex gap-1.5">
          {([["Previous card", at - 1, "M10 3.5 5.5 8l4.5 4.5"], ["Next card", at + 1, "M6 3.5 10.5 8 6 12.5"]] as const).map(([label, to, d]) => (
            <button key={label} type="button" aria-label={label} disabled={!cards[to]} onClick={() => go(to)} className={arrow}>
              <svg viewBox="0 0 16 16" aria-hidden className="size-4" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
            </button>
          ))}
        </div>
      </div>
      <div ref={strip} className="relative grid grid-cols-5 gap-3 max-sm:flex max-sm:overflow-x-auto max-sm:[scrollbar-width:none]" role="group" aria-label="ID cards">
        {cards.map((s, i) => (
          <button
            key={s}
            type="button"
            aria-pressed={i === at}
            aria-label={`${styleLabel[s]} card`}
            onClick={() => go(i)}
            className={cn("cursor-pointer rounded-md bg-ground px-[18%] py-6 transition-[background-color] duration-150 hover:bg-raised max-sm:w-[42%] max-sm:shrink-0 max-sm:px-[7%] max-sm:py-4", i === at && "bg-raised")}
          >
            <PassFace {...person} style={s} />
          </button>
        ))}
      </div>
    </div>
  );
}
