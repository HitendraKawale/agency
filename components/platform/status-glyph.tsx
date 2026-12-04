"use client";

import { useEffect, useState } from "react";
import { table } from "@/lib/platform/motion";

export const glyphStates = [
  "request", "proposal", "revision", "accepted", "active", "paused", "closed", "draft", "issued",
  "overdue", "paid", "waiting", "done", "failed", "ontrack", "atrisk", "late",
] as const;
export type GlyphState = (typeof glyphStates)[number];

/**
 * A 14px ring that fills as a thing advances (DIRECTION.md, rule 4). Colour is the state's, and the word
 * that names the state always sits beside it: the glyph alone never carries the meaning. The markup is
 * the Doop StatusGlyph's; components/platform/platform.css styles it by `data-state`.
 */
export function StatusGlyph({ state, leaving }: { state: GlyphState; leaving?: boolean }) {
  return (
    <span className="sg" data-pf="StatusGlyph" data-state={state} data-leaving={leaving ? "" : undefined} aria-hidden>
      <svg viewBox="0 0 14 14">
        <circle className="ring" cx="7" cy="7" r="6" />
        <circle className="pie" cx="7" cy="7" r="3" transform="rotate(-90 7 7)" />
        <circle className="disc" cx="7" cy="7" r="6.75" />
        <path className="tick" d="M4.4 7.2 6.2 9l3.4-3.7" />
        <path className="pause" d="M5.6 4.8v4.4M8.4 4.8v4.4" />
        <path className="bang" d="M7 3.9v3.6M7 9.6v.2" />
        <path className="cross" d="M5 5l4 4M9 5 5 9" />
      </svg>
    </span>
  );
}

/**
 * A StatusGlyph that morphs when its state changes: the old one fades out as the new one fades in
 * (table.propertyChange). On first render it just appears, so a list never animates in.
 */
export function MorphGlyph({ state }: { state: GlyphState }) {
  const [view, setView] = useState<{ now: GlyphState; prev: GlyphState | null; moved: boolean }>({ now: state, prev: null, moved: false });
  if (view.now !== state) setView({ now: state, prev: view.now, moved: true });
  useEffect(() => {
    if (!view.prev) return;
    const t = setTimeout(() => setView((v) => ({ ...v, prev: null })), table.propertyChange);
    return () => clearTimeout(t);
  }, [view.prev]);
  return (
    <span className="pf-morph" data-still={view.moved ? undefined : ""}>
      {view.prev && <StatusGlyph key={`out-${view.prev}`} state={view.prev} leaving />}
      <StatusGlyph key={view.now} state={view.now} />
    </span>
  );
}
