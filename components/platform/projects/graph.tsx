"use client";

import { motion, useReducedMotion } from "motion/react";
import { useLayoutEffect, useState, type RefObject } from "react";
import type { Branch, Stretch } from "@/lib/platform/project";

export const tone = (state?: Branch["state"]) => (state === "active" ? "var(--color-state-good)" : state === "waiting" ? "var(--color-state-attention)" : "#4d4d4d");

/** px: where main is, and how far apart the lanes are. */
export const laneAt = (lane: number, phone: boolean) => (phone ? 15 + lane * 20 : 20 + lane * 28);

/** Where each row's node is, by its `data-node`, measured again whenever a row opens, arrives or wraps. */
export function useNodes(box: RefObject<HTMLElement | null>, key: string): ReadonlyMap<string, number> {
  const [at, setAt] = useState<ReadonlyMap<string, number>>(new Map());
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const top = el.getBoundingClientRect().top;
      const now = new Map([...el.querySelectorAll<HTMLElement>("[data-node]")].map((n) => {
        const r = n.getBoundingClientRect();
        return [n.dataset.node!, Math.round((r.top + r.height / 2 - top) * 2) / 2] as const;
      }));
      setAt((was) => (was.size === now.size && [...now].every(([id, y]) => was.get(id) === y) ? was : now));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [box, key]);
  return at;
}

const BEND = 13;
/** Up the lane from `low` to `high`, leaving main at the bottom when `leaves`, and coming back to it at the top when `joins`. */
function up(x0: number, x: number, low: number, high: number, leaves: boolean, joins: boolean): string {
  const r = Math.min(BEND, Math.max(0, (low - high) / 2), x - x0);
  const start = leaves ? `M${x0} ${low} H${x - r} Q${x} ${low} ${x} ${low - r}` : `M${x} ${low}`;
  return joins ? `${start} V${high + r} Q${x} ${high} ${x - r} ${high} H${x0}` : `${start} V${high}`;
}

/**
 * The git lines behind the whole timeline, drawn once as one picture: main from the first day to now, a branch beside it
 * from where it left to where the client said yes, and dashed from now to the launch for what is still open.
 */
export function Lines({ at, ids, stretches, phone, lit, live, state }: { at: ReadonlyMap<string, number>; /** the history's rows, newest first */ ids: readonly string[]; stretches: readonly Stretch[]; phone: boolean; /** the branch being looked at: the others step back */ lit: string | null; /** there is a launch above it all */ live: boolean; /** one strand on its own: main is that line, in its colour */ state?: Branch["state"] }) {
  const still = useReducedMotion();
  const y = (id: string | undefined) => (id === undefined ? undefined : at.get(id));
  const [top, bottom] = [y(ids[0]), y(ids.at(-1))];
  if (top === undefined || bottom === undefined) return null;
  const x0 = laneAt(0, phone);
  const launch = live ? y("live") : undefined;
  const draw = { initial: { pathLength: still ? 1 : 0 }, animate: { pathLength: 1 }, transition: { duration: 1.1, ease: [0.16, 1, 0.3, 1] as const } };
  const dashed = { strokeDasharray: "1 7", strokeLinecap: "round" as const, strokeWidth: 2.5 };
  const dim = (id: string) => ({ opacity: lit && lit !== id ? 0.25 : 1, transition: "opacity 200ms" });
  return (
    <svg className="pointer-events-none absolute left-0 top-0 h-full w-32 overflow-visible fill-none" aria-hidden>
      <g style={dim("main")}>
        {launch !== undefined && <path d={`M${x0} ${top} V${launch}`} stroke="#7a7a7a" {...dashed} />}
        <motion.path d={`M${x0} ${bottom} V${top}`} stroke={state ? tone(state) : "#8c8c8c"} strokeWidth={2} {...draw} />
      </g>
      {stretches.toReversed().map(({ branch: b, from, to, merged }) => {
        const [low, high, next] = [y(ids[from]), y(ids[to]), y(`ahead-${b.id}`)];
        if (low === undefined || high === undefined) return null;
        const x = laneAt(b.lane, phone);
        return (
          <g key={b.id} style={dim(b.id)}>
            {!merged && next !== undefined && <path d={up(x0, x, high, launch ?? next, false, launch !== undefined)} stroke={tone(b.state)} {...dashed} />}
            <motion.path d={up(x0, x, low, high, true, merged)} stroke={tone(b.state)} strokeWidth={2} {...draw} />
          </g>
        );
      })}
    </svg>
  );
}
