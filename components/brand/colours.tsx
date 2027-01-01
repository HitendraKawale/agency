"use client";

// The colour systems: Depth as one field you can read a value off anywhere, the neutrals beside it, and
// Heat under both, laid out after Studio Gruhl's colour board for Rerun. Pressing a colour copies its hex.
import { useState, type PointerEvent } from "react";
import { colours } from "@/content/brand";
import { cn } from "@/lib/utils";
import { useCopy } from "./actions";

const near = [...colours.depth].reverse(); // the field runs from near, at the top, to far
const field = `linear-gradient(180deg, ${near.join(", ")})`;
const stops = [
  { name: "Depth, near", at: 0 },
  { at: 0.25 },
  { at: 0.5 },
  { at: 0.75 },
  { name: "Depth, far", at: 1 },
] as const;

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** The field's colour at `y`, 0 at the top and 1 at the bottom, mixed between stops as the gradient does. */
function depthAt(y: number) {
  const x = Math.min(1, Math.max(0, y)) * (near.length - 1);
  const i = Math.min(Math.floor(x), near.length - 2);
  const [a, b] = [channels(near[i] ?? "#000000"), channels(near[i + 1] ?? "#000000")];
  return `#${a.map((c, k) => Math.round(c + ((b[k] ?? c) - c) * (x - i)).toString(16).padStart(2, "0")).join("")}`;
}
/** Black or white, whichever reads better on `hex`. */
const inkOn = (hex: string) => {
  const [r = 0, g = 0, b = 0] = channels(hex).map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#000" : "#fff";
};

function Swatch({ name, hex, className, at }: { name?: string; hex: string; className?: string; /** where it sits on the depth field, which then shows through */ at?: number }) {
  const { copy, done, failed } = useCopy();
  return (
    <button
      type="button"
      onClick={() => void copy(hex)}
      aria-label={`Copy ${name ?? "depth"}, ${hex}`}
      className={cn("flex cursor-pointer items-start justify-between gap-2 px-4 py-3.5 text-left text-sm font-medium outline-offset-[-4px] focus-visible:outline-2 focus-visible:outline-current max-sm:px-3", className)}
      style={{ background: at === undefined ? hex : undefined, top: at === undefined || at === 1 ? undefined : `${at * 100}%`, color: inkOn(hex) }}
    >
      <span>{name}</span>
      <span className="tabular-nums" aria-live="polite">{done ? "Copied" : failed ? "Couldn't copy" : hex.toUpperCase()}</span>
    </button>
  );
}

function Depth() {
  const [y, setY] = useState<number | null>(null);
  const { copy, done } = useCopy();
  const hex = y === null ? null : depthAt(y);
  const read = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch") return;
    const r = e.currentTarget.getBoundingClientRect();
    setY((e.clientY - r.top) / r.height);
  };
  return (
    <div
      className="relative min-h-[640px] cursor-crosshair max-sm:min-h-[420px]"
      style={{ background: field }}
      onPointerMove={read}
      onPointerLeave={() => setY(null)}
      onClick={(e) => hex && e.target === e.currentTarget && void copy(hex)}
    >
      {stops.map((s) => (
        <Swatch
          key={s.at}
          at={s.at}
          name={"name" in s ? s.name : undefined}
          hex={depthAt(s.at)}
          className={cn("absolute right-0 transition-opacity duration-150", "name" in s && "left-0", s.at === 1 ? "bottom-0" : s.at > 0 && "-translate-y-1/2", hex && "opacity-0 focus-visible:opacity-100")}
        />
      ))}
      {hex && y !== null && (
        <span aria-hidden className="pointer-events-none absolute right-4 -translate-y-1/2 text-sm font-medium tabular-nums" style={{ top: `clamp(18px, ${y * 100}%, calc(100% - 18px))`, color: inkOn(hex) }}>
          {done ? "Copied" : hex.toUpperCase()}
        </span>
      )}
    </div>
  );
}

export function Colours() {
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 overflow-hidden rounded-md">
        <Depth />
        <div className="grid">{colours.neutral.map((c) => <Swatch key={c.name} {...c} />)}</div>
      </div>
      <div className="grid grid-cols-5 overflow-hidden rounded-md max-sm:grid-cols-1">
        {colours.heat.map((c) => <Swatch key={c.name} name={`Heat, ${c.name.toLowerCase()}`} hex={c.hex} className="h-[220px] max-lg:h-40 max-lg:flex-col max-lg:justify-start max-sm:h-auto max-sm:flex-row max-sm:justify-between" />)}
      </div>
    </div>
  );
}
