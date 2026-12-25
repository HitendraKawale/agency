"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** How often a page asks for what changed while it is on screen. */
const EVERY_MS = 20_000;
/** A tab nobody has touched for this long stops asking: each time would keep the database from going to sleep. */
const IDLE_MS = 5 * 60_000;
const TOUCHES = ["pointermove", "pointerdown", "keydown", "wheel", "touchmove"] as const;

/**
 * Reads the page's data again every 20 seconds and at once when you come back to the tab, while `on`: what the others in
 * the crew changed, or whether an email has gone. It stops while nobody touches the page, and asks at once when somebody does.
 */
export function useRefresh(on: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!on) return;
    let touched = Date.now();
    const idle = () => Date.now() - touched > IDLE_MS;
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const touch = () => {
      const back = idle();
      touched = Date.now();
      if (back) refresh();
    };
    const seen = () => {
      touched = Date.now();
      refresh();
    };
    const every = setInterval(() => idle() || refresh(), EVERY_MS);
    document.addEventListener("visibilitychange", seen);
    for (const t of TOUCHES) window.addEventListener(t, touch, { passive: true });
    return () => {
      clearInterval(every);
      document.removeEventListener("visibilitychange", seen);
      for (const t of TOUCHES) window.removeEventListener(t, touch);
    };
  }, [on, router]);
}
