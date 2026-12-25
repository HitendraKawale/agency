"use client";

import { animate, useMotionValue, useSpring, useTransform, useVelocity, type MotionValue } from "motion/react";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { board } from "@/lib/platform/motion";
import type { PipelineRow } from "@/lib/platform/pipeline";

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The card in the hand: where it came from, its size, and where on it the pointer took hold. */
export type Held = { row: PipelineRow; from: string; width: number; height: number; grabX: number; grabY: number };

type Options = {
  scroller: RefObject<HTMLElement | null>;
  /** what the column does with the card: keep it, send it home after doing its thing, or not take it */
  takes: (row: PipelineRow, key: string) => "keeps" | "returns" | null;
  /** the card has landed in a column that takes it */
  onDrop: (row: PipelineRow, key: string) => void;
  /** let go over a column that doesn't; the card is on its way home */
  onRefuse: (row: PipelineRow, key: string) => void;
};

/**
 * Picking a card up and putting it down, after Bakai Tolondu uulu's board (bakai.me/lab/pipeline). The card
 * follows the pointer from where it was taken, leans with its speed, and lands on the gap that is open for it
 * (`[data-hole]`, drawn by board.tsx). A mouse lifts it after a few pixels, a finger after a short hold, so a
 * phone still scrolls. Esc puts it back. `over` is the column whose gap is open; its own column while none takes it.
 */
export function useCardDrag({ scroller, takes, onDrop, onRefuse }: Options) {
  const [held, setHeld] = useState<Held | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const lift = useMotionValue(0);
  const upright = useMotionValue(1);
  const shown = useMotionValue(1);
  const lean = useSpring(useTransform(useVelocity(x), [-board.leanAt, board.leanAt], [-board.lean, board.lean], { clamp: true }), board.leanSpring);
  const rotate: MotionValue<number> = useTransform(() => lean.get() * upright.get());

  // the handlers live as long as a press does, so they read what the page has now from here
  const live = useRef({ takes, onDrop, onRefuse });
  useEffect(() => {
    live.current = { takes, onDrop, onRefuse };
  });
  const stop = useRef<(() => void) | null>(null);
  /** ends a landing now, its drop included: a quick second press, or the page going away */
  const settle = useRef<(() => void) | null>(null);
  useEffect(() => () => (settle.current ?? stop.current)?.(), []);
  /** true from a pick-up until the next press, so the click that ends a drag doesn't open the peek */
  const dragged = useRef(false);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>, row: PipelineRow, from: string) => {
      dragged.current = false;
      settle.current?.();
      // Control-click is a Mac's right click
      if (stop.current || e.button !== 0 || e.ctrlKey) return;
      const card = e.currentTarget;
      const touch = e.pointerType === "touch";
      const start = { x: e.clientX, y: e.clientY };
      const at = { ...start };
      let mode: "pressed" | "held" | "landing" = "pressed";
      let grab = { x: 0, y: 0 };
      let column = from;
      let refused: string | null = null;
      let frame = 0;

      const place = () => {
        x.set(at.x - grab.x);
        y.set(at.y - grab.y);
        const key = columnAt(scroller.current, at.x, at.y);
        refused = key !== null && key !== from && live.current.takes(row, key) === null ? key : null;
        const next = key !== null && refused === null ? key : from;
        if (next !== column) {
          column = next;
          setOver(next);
        }
      };

      /** near an edge the board scrolls under the card, faster the closer it is */
      const scroll = () => {
        const el = scroller.current;
        if (!el || mode !== "held") return;
        const box = el.getBoundingClientRect();
        const pull = (p: number, a: number, b: number) =>
          p < a + board.edge ? -Math.min(1, (a + board.edge - p) / board.edge) : p > b - board.edge ? Math.min(1, (p - (b - board.edge)) / board.edge) : 0;
        const before = [el.scrollLeft, el.scrollTop];
        el.scrollLeft += pull(at.x, box.left, box.right) * board.edgeSpeed;
        el.scrollTop += pull(at.y, box.top, box.bottom) * board.edgeSpeed;
        if (before[0] !== el.scrollLeft || before[1] !== el.scrollTop) place();
        frame = requestAnimationFrame(scroll);
      };

      const pickUp = () => {
        const box = card.getBoundingClientRect();
        mode = "held";
        dragged.current = true;
        grab = { x: start.x - box.left, y: start.y - box.top };
        x.jump(box.left);
        y.jump(box.top);
        lean.jump(0);
        upright.jump(still() ? 0 : 1);
        shown.jump(1);
        lift.jump(0);
        animate(lift, 1, { duration: still() ? 0 : board.lift / 1000, ease: board.settle });
        document.documentElement.style.cursor = "grabbing";
        setOver(from);
        setHeld({ row, from, width: box.width, height: box.height, grabX: grab.x, grabY: grab.y });
        place();
        frame = requestAnimationFrame(scroll);
      };

      const finish = (to: string | null) => {
        stop.current?.();
        stop.current = null;
        settle.current = null;
        if (to !== null) live.current.onDrop(row, to);
        setHeld(null);
        setOver(null);
      };

      const land = (to: string | null) => {
        mode = "landing";
        listen(false);
        cancelAnimationFrame(frame);
        document.documentElement.style.cursor = "";
        const hole = scroller.current?.querySelector("[data-hole]")?.getBoundingClientRect();
        if (still() || !hole) return finish(to);
        // held still for the landing: the gap was measured where the board is now
        const view = scroller.current?.getBoundingClientRect() ?? hole;
        // a gap scrolled out of view: the card goes that way and fades at the edge, not across the whole screen
        const top = Math.min(view.bottom, Math.max(view.top, hole.top));
        if (hole.bottom < view.top || hole.top > view.bottom) animate(shown, 0, { duration: board.landMin / 1000, ease: "linear" });
        const seconds = Math.min(board.landMax, board.landMin + Math.hypot(hole.left - x.get(), top - y.get()) / board.landSpeed) / 1000;
        animate(upright, 0, { duration: seconds * 0.55, ease: board.settle });
        animate(lift, 0, { duration: seconds * 0.9, ease: "linear" });
        const across = animate(x, hole.left, { duration: seconds, ease: board.land });
        const down = animate(y, hole.bottom < view.top || hole.top > view.bottom ? top : hole.top, { duration: seconds, ease: board.land });
        let gone = false;
        stop.current = () => {
          gone = true;
          across.stop();
          down.stop();
        };
        settle.current = () => finish(to);
        // both: an axis with no way to go is done at once
        void Promise.all([across, down]).then(() => {
          if (!gone) finish(to);
        });
      };
      const cancel = () => {
        if (mode !== "held") return end();
        column = from;
        setOver(from);
        // the gap at home has to be drawn before the card can fly to it
        requestAnimationFrame(() => land(null));
        mode = "landing";
      };
      const end = () => {
        listen(false);
        stop.current = null;
      };

      const move = (m: PointerEvent) => {
        if (m.pointerId !== e.pointerId) return;
        at.x = m.clientX;
        at.y = m.clientY;
        // the release went to something else, such as a menu
        if (!touch && m.buttons === 0) return cancel();
        if (mode === "held") return place();
        const gone = Math.hypot(at.x - start.x, at.y - start.y);
        // a finger that moves before the hold is up is scrolling
        if (touch && gone > board.touchSlop) return end();
        if (!touch && gone >= board.slop) pickUp();
      };
      const up = (m: PointerEvent) => {
        if (m.pointerId !== e.pointerId) return;
        if (mode === "pressed") return end();
        if (mode !== "held") return;
        // the project may have changed since the pointer last moved
        place();
        if (refused !== null) live.current.onRefuse(row, refused);
        if (column !== from && live.current.takes(row, column) === "returns") {
          live.current.onDrop(row, column);
          return cancel();
        }
        land(column === from ? null : column);
      };
      const lost = (m: PointerEvent) => {
        if (m.pointerId === e.pointerId) cancel();
      };
      const key = (k: KeyboardEvent) => {
        if (mode !== "held") return;
        // the page's own keys would act on the card in the hand
        k.stopPropagation();
        if (k.key === "Escape") cancel();
      };
      const quiet = (t: Event) => {
        if (mode === "held") t.preventDefault();
      };
      const wait = touch
        ? window.setTimeout(() => {
            if (mode === "pressed") pickUp();
          }, board.hold)
        : 0;
      function listen(on: boolean) {
        const f = on ? "addEventListener" : "removeEventListener";
        window[f]("pointermove", move as EventListener);
        window[f]("pointerup", up as EventListener);
        window[f]("pointercancel", lost as EventListener);
        window[f]("blur", cancel);
        window[f]("keydown", key as EventListener, true);
        // once a finger holds the card the page must not scroll or open the long-press menu
        window[f]("touchmove", quiet, { passive: false } as AddEventListenerOptions);
        window[f]("contextmenu", quiet);
        if (!on) clearTimeout(wait);
      }
      listen(true);
      stop.current = () => {
        listen(false);
        cancelAnimationFrame(frame);
        document.documentElement.style.cursor = "";
      };
    },
    [scroller, x, y, lift, lean, upright, shown],
  );

  return { held, over, x, y, lift, shown, rotate, onPointerDown, dragged };
}

/** The column under a point, with some give between and around them; null when it is off the board. */
function columnAt(scroller: HTMLElement | null, px: number, py: number): string | null {
  if (!scroller) return null;
  const box = scroller.getBoundingClientRect();
  if (py < box.top - board.reach || py > box.bottom + board.reach) return null;
  let best: string | null = null;
  let nearest: number = board.reach;
  for (const el of scroller.querySelectorAll<HTMLElement>("[data-group-key]")) {
    const c = el.getBoundingClientRect();
    const away = px < c.left ? c.left - px : px > c.right ? px - c.right : 0;
    if (away < nearest) {
      nearest = away;
      best = el.dataset.groupKey ?? null;
    }
  }
  return best;
}
