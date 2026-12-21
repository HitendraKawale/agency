// Vendored from Bakai Tolondu uulu's animated icons (bakai.me/lab), as published 21 Dec 2026.
// One change: it listens to pointerenter/pointerleave, which don't bubble, so moving from a row's icon to its
// label is not "leaving" (pointerover/pointerout fire on every child and sped the gesture up mid-row).
import { useEffect, useRef } from "react";

// ---------------------------------------------------------------------------
// useIconGesture — play once on hover, guaranteed to finish.
//
// Driving straight off :hover tears the animation off the moment the pointer
// leaves and snaps the icon back to rest mid-gesture, which is the ugliest frame
// in any set. So: a dwell earns the gesture, animation.finished ends it, and
// leaving early only speeds it up. data-go is an ATTRIBUTE, not a class, because
// React patches className on re-render and would kill it mid-flight.

export function useIconGesture<T extends HTMLElement>(enabled = true) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    const DWELL = 130, EXIT = 2.2;
    let timer: number | undefined;
    const ours = (a: Animation) =>
      (a as Animation & { animationName?: string }).animationName?.startsWith("lg-");
    const enter = () => {
      if (el.hasAttribute("data-go") || timer !== undefined) return;
      timer = window.setTimeout(() => {
        timer = undefined;
        el.setAttribute("data-go", "");
        const running = el.getAnimations({ subtree: true }).filter(ours);
        if (!running.length) return el.removeAttribute("data-go");
        void Promise.allSettled(running.map((a) => a.finished))
          .then(() => el.removeAttribute("data-go"));
      }, DWELL);
    };
    const leave = () => {
      if (timer !== undefined) { clearTimeout(timer); timer = undefined; return; }
      el.getAnimations({ subtree: true }).filter(ours)
        .forEach((a) => a.updatePlaybackRate(EXIT));
    };
    el.addEventListener("pointerenter", enter);
    el.addEventListener("pointerleave", leave);
    return () => {
      el.removeEventListener("pointerenter", enter);
      el.removeEventListener("pointerleave", leave);
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [enabled]);
  return ref;
}
