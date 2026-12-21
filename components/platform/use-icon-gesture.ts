"use client";

// After Bakai Tolondu uulu's useIconGesture (bakai.me/lab/animating-icons, Jul 2026). Changed here: it listens
// to pointerenter/pointerleave, which don't bubble, so moving from a row's icon to its label no longer counts as
// leaving; the timings come from lib/platform/motion.ts; and it only watches the platform's gesture keyframes.
import { useEffect, useRef } from "react";
import { gesture } from "@/lib/platform/motion";

/** Keyframes in components/platform/motion.css that are gestures start with this. */
const PREFIX = "pf-g-";

const ours = (a: Animation) => (a as Animation & { animationName?: string }).animationName?.startsWith(PREFIX) ?? false;

/**
 * Plays an icon's gesture once when the pointer rests on the element, and makes sure it finishes. Driving it from
 * :hover would tear it off mid-gesture when the pointer leaves, so: a dwell earns the gesture (it sets `data-go`,
 * which motion.css keys the keyframes on), `animation.finished` clears it, and leaving early only speeds it up.
 * `data-go` is an attribute because React rewrites className on re-render and would stop it mid-flight.
 * Pass `false` with reduced motion, and the icon stays at rest.
 */
export function useIconGesture<T extends HTMLElement>(enabled = true) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    let timer: number | undefined;
    const enter = () => {
      if (el.hasAttribute("data-go") || timer !== undefined) return;
      timer = window.setTimeout(() => {
        timer = undefined;
        el.setAttribute("data-go", "");
        const running = el.getAnimations({ subtree: true }).filter(ours);
        if (!running.length) return el.removeAttribute("data-go");
        void Promise.allSettled(running.map((a) => a.finished)).then(() => el.removeAttribute("data-go"));
      }, gesture.dwell);
    };
    const leave = () => {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
        return;
      }
      el.getAnimations({ subtree: true })
        .filter(ours)
        .forEach((a) => a.updatePlaybackRate(gesture.exitRate));
    };
    el.addEventListener("pointerenter", enter);
    el.addEventListener("pointerleave", leave);
    return () => {
      el.removeEventListener("pointerenter", enter);
      el.removeEventListener("pointerleave", leave);
      if (timer !== undefined) clearTimeout(timer);
      el.removeAttribute("data-go");
    };
  }, [enabled]);
  return ref;
}
