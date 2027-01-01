"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { spring, table } from "@/lib/platform/motion";

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const glide = { duration: table.travel, easing: spring.surface };
const always = () => true;

/** Every row and group in a list, by key, and where it stands. offsetTop leaves out any transform, so a row caught mid-travel is measured where it is going. */
function measure(el: HTMLElement) {
  const parts = [...el.querySelectorAll<HTMLElement>("[data-row-id], [data-group-key]")].map((n) => ({ n, row: n.dataset.rowId !== undefined, key: n.dataset.rowId ?? `group:${n.dataset.groupKey}` }));
  return { parts, tops: new Map(parts.map((p) => [p.key, p.n.offsetTop])), order: parts.map((p) => p.key).join() };
}

/**
 * What happens to a list when its data changes, in every list of /admin. A row whose group or order changed travels to
 * its new place and the rows it passes make room; a row that wasn't there fades in where it lands, once the ones making
 * room are off its place; a row someone else changed (`isMine` says whose) pulses once (table.liveUpdate). Changing the
 * view or the Display options (`shape`) redraws the list without any of it: that is a different list, not news. Off
 * (`on`) while the board shows, which has its own (use-board-motion.ts).
 *
 * `list` holds rows marked `data-row-id` and groups marked `data-group-key`, whose first child is their heading.
 */
export function useRowMotion<Row extends { id: string | number; rev?: number }>(list: RefObject<HTMLElement | null>, rows: readonly Row[], shape: string, isMine: (row: Row) => boolean = always, on = true) {
  const last = useRef<{ shape: string; order: string; tops: Map<string, number>; revs: Map<string, number | undefined> } | null>(null);
  useLayoutEffect(() => {
    const el = on ? list.current : null;
    if (!el) {
      last.current = null;
      return;
    }
    const { parts, tops, order } = measure(el);
    const was = last.current;
    last.current = { shape, order, tops, revs: new Map(rows.map((r) => [String(r.id), r.rev])) };
    if (!was || was.shape !== shape) return;

    if (was.order !== order) {
      const moves = still()
        ? []
        : parts.flatMap(({ n, key, row }) => {
            const dy = (was.tops.get(key) ?? n.offsetTop) - n.offsetTop;
            return dy ? [{ n, dy, row }] : [];
          });
      const far = moves.filter((m) => m.row).map((m) => Math.abs(m.dy));
      const furthest = Math.max(0, ...far);
      // when a row leaves, the rest close up by the same distance and none of them leads
      const led = moves.length > 1 && far.filter((d) => d === furthest).length === 1;
      for (const { n, dy, row } of moves) {
        // the row that was moved passes over the others
        const over = led && row && Math.abs(dy) === furthest ? { zIndex: 1, backgroundColor: "var(--color-raised)" } : {};
        (row ? n : n.firstElementChild)?.animate([{ transform: `translateY(${dy}px)`, ...over }, { transform: "none", ...over }], glide);
      }
      for (const { n, key, row } of parts) {
        if (was.tops.has(key)) continue;
        (row ? n : n.firstElementChild)?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: table.propertyChange, delay: moves.length ? table.makeRoom : 0, easing: "ease-out", fill: "backwards" });
      }
    }
    for (const r of rows) {
      const id = String(r.id);
      if (!was.revs.has(id) || was.revs.get(id) === r.rev || isMine(r)) continue;
      el.querySelector(`[data-row-id="${CSS.escape(id)}"]`)?.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: table.liveUpdate,
        easing: "ease-out",
        pseudoElement: "::after",
      });
    }
  }, [list, rows, shape, isMine, on]);

  // a person opened in place or a narrower window moves rows with no news in it: only where they stand is kept
  useEffect(() => {
    const el = on ? list.current : null;
    if (!el) return;
    const seen = new ResizeObserver(() => {
      if (last.current) last.current.tops = measure(el).tops;
    });
    seen.observe(el);
    return () => seen.disconnect();
  }, [list, on]);
}
