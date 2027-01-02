"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import { micro, spring, table } from "@/lib/platform/motion";

/**
 * One cursor for a list, first inside its scrolling box and moved to the row under it, so J and K read as one thing travelling and not as two rows
 * fading. `at` is the row's selector (null hides it). `shape` names the list itself: when that changes, a new search or
 * another view, the cursor is simply there. When the row moved and the cursor didn't, it rides along with the row.
 */
export function Cursor({ at, shape }: { at: string | null; shape: string }) {
  const cursor = useRef<HTMLDivElement>(null);
  const last = useRef<{ at: string | null; shape: string; top: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const el = cursor.current;
    if (!el) return;
    const row = at ? el.parentElement?.querySelector<HTMLElement>(at) : null;
    el.style.opacity = row ? "1" : "0";
    if (!row) {
      last.current = null;
      return;
    }
    const was = last.current;
    const [top, height] = [row.offsetTop, row.offsetHeight];
    if (was && was.at === at && was.top === top && was.height === height && was.shape === shape) return;
    last.current = { at, shape, top, height };
    const jump = !was || was.shape !== shape || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.style.transition = jump ? "none" : `transform ${was.at === at ? table.travel : micro.cursor}ms ${spring.surface}`;
    el.style.height = `${height}px`;
    el.style.transform = `translateY(${top}px)`;
  });
  return <div ref={cursor} className="pf-cursor" aria-hidden />;
}

/**
 * What a panel shows changed to the next or previous item: the new content arrives from that side,
 * already part visible so the panel never blinks. Holding J down
 * swaps it plainly, so a fast read never turns into a flicker.
 */
export function useSwap(body: RefObject<HTMLElement | null>, id: string | undefined, position: number) {
  const last = useRef<{ id: string | undefined; position: number; when: number } | null>(null);
  useLayoutEffect(() => {
    const was = last.current;
    if (was && was.id === id) {
      was.position = position;
      return;
    }
    const when = performance.now();
    last.current = { id, position, when };
    if (!was?.id || !id || when - was.when < micro.swap) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const from = still ? "none" : `translateY(${position >= was.position ? 6 : -6}px)`;
    body.current?.animate([{ opacity: 0.35, transform: from }, { opacity: 1, transform: "none" }], { duration: micro.swap, easing: spring.surface });
  }, [body, id, position]);
}
