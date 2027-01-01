"use client";

// A moving field of one of our colour ramps, whose colour can be read anywhere. Depth moves as Studio Gruhl's
// colour board does (reference/rerun/video 03-Colors): it holds, slides on to its next part, and the values
// down its side are typed again for the colours now beside them. Heat flows without stopping, as in our art.
//
// It is computed here on a small canvas that the browser scales up, not in a shader, so that the value
// shown under the pointer comes from the same sum as the colour drawn there. Resting a mouse on it holds it still, so what is
// read is what a click copies. It runs only on screen, and with reduced motion it is one still picture.
import { useEffect, useRef, type PointerEvent } from "react";
import { useStill } from "@/components/ui/use-still";
import { cn } from "@/lib/utils";
import { useCopy } from "./actions";

type RGB = readonly [number, number, number];
const channels = (hex: string): RGB => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const toHex = (c: RGB) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
/** Black or white, whichever reads better on a colour. */
export const inkOn = (hex: string) => {
  const [r, g, b] = channels(hex).map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#000" : "#fff";
};

const HOLD = 1.5, SLIDE = 2.2; // seconds
const LABELS = [0.035, 0.27, 0.5, 0.73, 0.965]; // down the side
const ease = (s: number) => (s < 0.5 ? 8 * s ** 4 : 1 - (-2 * s + 2) ** 4 / 2);
/** Soft ragged noise along one axis, about -1 to 1. */
const ragged = (x: number, t: number) => 0.5 * Math.sin(x * 9 + t * 0.5) + 0.3 * Math.sin(x * 23 - t * 0.8 + 1.7) + 0.2 * Math.sin(x * 51 + t * 0.6 + 4.1);

/** Where on its ramp each point of a field is at `t` seconds; 1 is once round. */
const MOVES = {
  depth: (x: number, y: number, t: number) => {
    const n = Math.floor(t / (HOLD + SLIDE)), into = t - n * (HOLD + SLIDE);
    const s = into < HOLD ? 0 : ease((into - HOLD) / SLIDE);
    // near to far fills the height, and each slide moves on by half of it; the edges run while it slides
    return (n + s) * 0.25 + y * 0.5 + ragged(x, t) * (0.006 + 0.028 * Math.sin(Math.PI * s));
  },
  heat: (x: number, y: number, t: number) => {
    const u = x * 2.6, bend = Math.sin(u * 1.3 + t * 0.21) * 0.5 + Math.sin(u * 0.7 - y * 2.1 - t * 0.17) * 0.5;
    return y * 0.55 + bend * 0.22 + 0.06 * Math.sin(u * 3.1 + y * 3.7 + t * 0.33) - t * 0.045;
  },
} as const;

/** 1024 steps once round a ramp: there and back for one with two ends, straight round for a cycle. */
function wheel(stops: readonly string[], cycle: boolean) {
  const all = (cycle ? [...stops, ...stops.slice(0, 1)] : [...stops, ...stops.slice(0, -1).reverse()]).map(channels);
  return Array.from({ length: 1024 }, (_, i): RGB => {
    const p = (i / 1024) * (all.length - 1), k = Math.floor(p), f = p - k;
    const a = all[k] ?? [0, 0, 0], b = all[k + 1] ?? a;
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  });
}

export function Field({ move, stops, cycle = false, name, size, className }: { move: keyof typeof MOVES; stops: readonly string[]; cycle?: boolean; name: string; /** the small canvas, in its own pixels */ size: readonly [number, number]; className?: string }) {
  const still = useStill();
  const canvas = useRef<HTMLCanvasElement>(null);
  const title = useRef<HTMLSpanElement>(null);
  const side = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const time = useRef(0);
  const held = useRef(false);
  const read = useRef<(x: number, y: number) => string>(() => "#000000");
  const { copy, done, failed } = useCopy();
  const [w, h] = size;

  useEffect(() => {
    const c = canvas.current, g = c?.getContext("2d");
    if (!c || !g) return;
    const ramp = wheel(stops, cycle), at = MOVES[move], picture = g.createImageData(w, h);
    const pick = (x: number, y: number) => {
      const v = at(x, y, time.current);
      return ramp[Math.floor((v - Math.floor(v)) * 1024)] ?? ([0, 0, 0] as const);
    };
    read.current = (x, y) => toHex(pick(x, y));
    const draw = () => {
      for (let y = 0, i = 0; y < h; y++)
        for (let x = 0; x < w; x++, i += 4) {
          const [r, gr, b] = pick((x + 0.5) / w, (y + 0.5) / h);
          picture.data[i] = r; picture.data[i + 1] = gr; picture.data[i + 2] = b; picture.data[i + 3] = 255;
        }
      g.putImageData(picture, 0, 0);
      if (title.current) title.current.style.color = inkOn(read.current(0.05, 0.04));
      // typed again after each slide: one more letter of each every 45 ms
      const into = time.current % (HOLD + SLIDE), typed = still || time.current < HOLD || into > HOLD ? 7 : Math.ceil(into / 0.045);
      [...(side.current?.children ?? [])].forEach((el, k) => {
        if (!(el instanceof HTMLElement)) return;
        const hex = read.current(0.95, LABELS[k] ?? 0);
        el.textContent = hex.toUpperCase().slice(0, typed);
        el.style.color = inkOn(hex);
      });
    };
    draw();
    if (still) return;
    let raf = 0, last = 0;
    const frame = (now: number) => {
      // a dropped tab or a long frame must not jump the field
      if (!held.current) time.current += Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!held.current) draw();
      raf = requestAnimationFrame(frame);
    };
    const io = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(raf);
      if (!e?.isIntersecting) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    });
    io.observe(c);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [move, stops, cycle, w, h, still]);

  const spot = (e: { currentTarget: HTMLElement; clientX: number; clientY: number }) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))] as const;
  };
  const aim = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch" || !tip.current) return;
    held.current = true;
    const [x, y] = spot(e), hex = read.current(x, y);
    // beside the pointer, on whichever side has room
    tip.current.style.cssText = `opacity:1;left:${x * 100}%;top:${y * 100}%;transform:translate(${x > 0.8 ? "calc(-100% - 14px)" : "14px"},-50%);color:${inkOn(hex)}`;
    tip.current.dataset.hex = hex.toUpperCase();
  };
  const leave = () => {
    held.current = false;
    if (tip.current) tip.current.style.opacity = "0";
  };

  return (
    // the swatches under each field are the same colours as buttons, for a keyboard
    <div className={cn("relative cursor-crosshair overflow-hidden", className)} onPointerMove={aim} onPointerLeave={leave} onClick={(e) => void copy(read.current(...spot(e)))}>
      <canvas ref={canvas} width={w} height={h} role="img" aria-label={`The ${name.toLowerCase()} colours, moving`} className="absolute inset-0 size-full" />
      <span ref={title} className="pointer-events-none absolute top-3.5 left-4 text-sm font-medium max-sm:left-3" aria-live="polite">{done ? "Copied" : failed ? "Couldn't copy" : name}</span>
      {move === "depth" && (
        <div ref={side} aria-hidden className="pointer-events-none absolute inset-y-0 right-4 text-sm font-medium tabular-nums max-sm:right-3">
          {LABELS.map((y) => <span key={y} className="absolute right-0 -translate-y-1/2" style={{ top: `${y * 100}%` }} />)}
        </div>
      )}
      <span ref={tip} aria-hidden className="pointer-events-none absolute text-sm font-medium tabular-nums opacity-0 transition-opacity duration-150 before:content-[attr(data-hex)]" />
    </div>
  );
}
