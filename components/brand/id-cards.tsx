"use client";

// The crew's ID cards: the 3D badge from /join, hanging over the panel to grab, throw and turn over, and
// the six cards under it to change it to. The badge runs only while its panel is near the screen, because
// it holds a WebGL context of its own. Without WebGL or motion the chosen card hangs there flat.
import { useEffect, useMemo, useRef, useState } from "react";
import type { BadgeFace } from "@/components/platform/join/badge";
import { PassFace } from "@/components/platform/join/pass";
import { useBadge } from "@/components/platform/join/use-badge";
import { passStyles, styleLabel, type PassStyle } from "@/lib/crew/pass";
import { cn } from "@/lib/utils";

const person = { name: "Aryan Kathawale", title: "Founder", city: "Mumbai" };

function Hanging({ style }: { style: PassStyle }) {
  const face = useMemo<BadgeFace>(() => ({ ...person, style, email: "blankinterfaces.com", issued: "2026-12-24", back: ["Software made in God's image."] }), [style]);
  const { canvas, slot, flat } = useBadge(face);
  return (
    <>
      {!flat && <canvas ref={canvas} role="img" aria-label={`${styleLabel[style]} ID card on a strap`} className="absolute inset-0 size-full touch-pan-y" />}
      <div className="pointer-events-none absolute inset-0 grid place-items-center pt-[9%] max-sm:pt-[22%]">
        <div ref={slot} className="aspect-[300/424] h-[80%] max-sm:h-[72%]">{flat && <PassFace {...face} />}</div>
      </div>
    </>
  );
}

export function IdCards() {
  const [style, setStyle] = useState<PassStyle>("adam");
  const [near, setNear] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!panel.current) return;
    const io = new IntersectionObserver(([e]) => setNear(!!e?.isIntersecting), { rootMargin: "50% 0px" });
    io.observe(panel.current);
    return () => io.disconnect();
  }, []);
  return (
    <div className="grid gap-3">
      <div ref={panel} className="relative h-[785px] overflow-hidden rounded-md bg-ground max-lg:h-[640px] max-sm:h-[520px]">{near && <Hanging style={style} />}</div>
      <div className="grid grid-cols-6 gap-3 max-sm:grid-cols-3" role="group" aria-label="ID cards">
        {passStyles.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={s === style}
            aria-label={`${styleLabel[s]} card`}
            onClick={() => setStyle(s)}
            className={cn("cursor-pointer rounded-md bg-ground px-[12%] py-6 transition-[background-color] duration-150 hover:bg-raised max-sm:py-4", s === style && "bg-raised")}
          >
            <PassFace {...person} style={s} />
          </button>
        ))}
      </div>
    </div>
  );
}
