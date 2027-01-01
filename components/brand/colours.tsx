"use client";

// The colour systems: Depth and Heat each as a moving field over its swatches, and the neutrals beside
// Depth, laid out after Studio Gruhl's colour board for Rerun. Pressing any colour copies its hex.
import { colours } from "@/content/brand";
import { cn } from "@/lib/utils";
import { useCopy } from "./actions";
import { Field, inkOn } from "./field";

const near = [...colours.depth].reverse(); // the field runs from near, at the top, to far
const heat = colours.heat.map((c) => c.hex);

function Swatch({ name, hex, className }: { name?: string; hex: string; className?: string }) {
  const { copy, done, failed } = useCopy();
  return (
    <button
      type="button"
      onClick={() => void copy(hex)}
      aria-label={`Copy ${name ?? "depth"}, ${hex}`}
      className={cn("flex cursor-pointer items-start justify-between gap-2 px-4 py-3.5 text-left text-sm font-medium outline-offset-[-4px] focus-visible:outline-2 focus-visible:outline-current max-sm:px-3", className)}
      style={{ background: hex, color: inkOn(hex) }}
    >
      {name && <span>{name}</span>}
      <span className="tabular-nums" aria-live="polite">{done ? "Copied" : failed ? "Couldn't copy" : hex.toUpperCase()}</span>
    </button>
  );
}

export function Colours() {
  return (
    <div className="grid grid-cols-1 gap-20 max-lg:gap-12">
      <div className="grid grid-cols-1 gap-3">
        <div className="grid h-[776px] grid-cols-2 overflow-hidden rounded-md max-lg:h-[560px] max-sm:h-[440px]">
          <Field move="depth" stops={near} name="Depth" size={[120, 160]} />
          <div className="grid">{colours.neutral.map((c) => <Swatch key={c.name} {...c} />)}</div>
        </div>
        {/* every other stop, near to far */}
        <div className="grid grid-cols-9 overflow-hidden rounded-md max-lg:grid-cols-3">
          {near.filter((_, i) => i % 2 === 0).map((hex) => <Swatch key={hex} hex={hex} className="h-28 max-lg:h-16" />)}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3">
        <Field move="heat" stops={heat} cycle name="Heat" size={[224, 96]} className="h-[600px] rounded-md max-lg:h-[420px] max-sm:h-[300px]" />
        <div className="grid grid-cols-5 overflow-hidden rounded-md max-sm:grid-cols-1">
          {colours.heat.map((c) => <Swatch key={c.name} {...c} className="h-28 max-lg:flex-col max-lg:justify-start max-sm:h-auto max-sm:flex-row max-sm:justify-between" />)}
        </div>
      </div>
    </div>
  );
}
