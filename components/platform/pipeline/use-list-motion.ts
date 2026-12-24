"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { spring, table } from "@/lib/platform/motion";
import type { PipelineRow } from "@/lib/platform/pipeline";

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const glide = { duration: table.travel, easing: spring.surface };

/**
 * When the peek takes or gives back its column, the list changes width in one frame. This starts the right-hand
 * columns where they were and lets them glide to where they are, so nothing jumps.
 */
export function useColumnGlide(page: RefObject<HTMLElement | null>, beside: boolean) {
  const width = useRef(0);
  useEffect(() => {
    const el = page.current;
    if (!el) return;
    const seen = new ResizeObserver(() => (width.current = el.offsetWidth));
    seen.observe(el);
    return () => seen.disconnect();
  }, [page]);
  useLayoutEffect(() => {
    const el = page.current;
    if (!el) return;
    const dx = width.current - el.offsetWidth;
    width.current = el.offsetWidth;
    if (!dx || Math.abs(dx) === width.current || still()) return;
    for (const c of el.querySelectorAll<HTMLElement>(".lrr, .lrm, .ght, .pf-head > .ib")) {
      const { top } = c.getBoundingClientRect();
      if (top > window.innerHeight || top < -40) continue;
      c.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], glide);
    }
  }, [page, beside]);
}

/**
 * What happens to the list when its data changes. A row whose step or order changed travels to its new place and
 * the rows it passes make room; a row someone else changed pulses once (table.liveUpdate). Changing the view or
 * the Display options (`shape`) redraws the list without either: that is a different list, not news.
 */
export function useRowMotion(list: RefObject<HTMLElement | null>, rows: readonly PipelineRow[], shape: string, isMine: (row: PipelineRow) => boolean) {
  const last = useRef<{ shape: string; tops: Map<string, number>; revs: Map<string, number | undefined> } | null>(null);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const tops = new Map<string, number>();
    const parts = [...el.querySelectorAll<HTMLElement>("[data-row-id], [data-group-key]")];
    // offsetTop leaves out any transform, so a row caught mid-travel is measured where it is going
    for (const n of parts) tops.set(n.dataset.rowId ?? `group:${n.dataset.groupKey}`, n.offsetTop);
    const was = last.current;
    last.current = { shape, tops, revs: new Map(rows.map((r) => [r.id, r.rev])) };
    if (!was || was.shape !== shape) return;

    if (!still()) {
      const moves = parts.flatMap((n) => {
        const key = n.dataset.rowId ?? `group:${n.dataset.groupKey}`;
        const before = was.tops.get(key);
        const dy = before === undefined ? 0 : before - n.offsetTop;
        return dy ? [{ n, dy, row: n.dataset.rowId !== undefined }] : [];
      });
      const furthest = Math.max(0, ...moves.filter((m) => m.row).map((m) => Math.abs(m.dy)));
      for (const { n, dy, row } of moves) {
        // the row that was moved passes over the others
        const lead = row && Math.abs(dy) === furthest && moves.length > 1;
        const target = row ? n : (n.firstElementChild as HTMLElement);
        target.animate(
          [
            { transform: `translateY(${dy}px)`, ...(lead && { zIndex: 1, backgroundColor: "var(--color-raised)" }) },
            { transform: "none", ...(lead && { zIndex: 1, backgroundColor: "var(--color-raised)" }) },
          ],
          glide,
        );
      }
    }
    for (const r of rows) {
      if (!was.revs.has(r.id) || was.revs.get(r.id) === r.rev || isMine(r)) continue;
      el.querySelector(`[data-row-id="${CSS.escape(r.id)}"]`)?.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: table.liveUpdate,
        easing: "ease-out",
        pseudoElement: "::after",
      });
    }
  }, [list, rows, shape, isMine]);
}
