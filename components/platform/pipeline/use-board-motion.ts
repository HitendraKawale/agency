"use client";

import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import { spring, table } from "@/lib/platform/motion";
import type { Group, PipelineRow } from "@/lib/platform/pipeline";

/**
 * What happens to the board when its data changes: a card that changed column or order travels there and the ones
 * it passes make room; one a colleague changed pulses once. The list's version is use-list-motion.ts. Call what it
 * returns when a drag has just put its card down: everything is already where it belongs, so nothing travels.
 */
export function useBoardMotion(scroller: RefObject<HTMLElement | null>, groups: readonly Group[], shape: string, isMine: (row: PipelineRow) => boolean) {
  const landed = useRef(false);
  const last = useRef<{ shape: string; order: string; width: number; spots: Map<string, { x: number; y: number }>; revs: Map<string, number | undefined> } | null>(null);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const order = groups.map((g) => `${g.key}:${g.rows.map((r) => r.id).join()}`).join("|");
    const box = el.getBoundingClientRect();
    const cards = [...el.querySelectorAll<HTMLElement>("[data-row-id]")];
    // the wrapper never moves; only the card inside it does, so a card caught mid-travel is measured where it is going
    const spots = new Map(
      cards.map((n) => {
        const r = n.getBoundingClientRect();
        return [n.dataset.rowId ?? "", { x: r.left - box.left + el.scrollLeft, y: r.top - box.top + el.scrollTop }];
      }),
    );
    const was = last.current;
    const rows = groups.flatMap((g) => g.rows);
    last.current = { shape, order, width: box.width, spots, revs: new Map(rows.map((r) => [r.id, r.rev])) };
    const placed = landed.current;
    landed.current = false;
    if (!was || was.shape !== shape) return;

    if (!placed && was.order !== order && was.width === box.width && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      for (const n of cards) {
        const id = n.dataset.rowId ?? "";
        const from = was.spots.get(id);
        const to = spots.get(id);
        if (!from || !to || (from.x === to.x && from.y === to.y)) continue;
        // the one that changed column passes over the others
        const zIndex = from.x === to.x ? 0 : 1;
        n.firstElementChild?.animate(
          [
            { transform: `translate(${from.x - to.x}px, ${from.y - to.y}px)`, position: "relative", zIndex },
            { transform: "none", position: "relative", zIndex },
          ],
          { duration: table.travel, easing: spring.surface },
        );
      }
    }
    for (const r of rows) {
      if (!was.revs.has(r.id) || was.revs.get(r.id) === r.rev || isMine(r)) continue;
      el.querySelector(`[data-row-id="${CSS.escape(r.id)}"] [data-card]`)?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: table.liveUpdate, easing: "ease-out", pseudoElement: "::after" });
    }
  }, [scroller, groups, shape, isMine]);
  return useCallback(() => {
    landed.current = true;
  }, []);
}
