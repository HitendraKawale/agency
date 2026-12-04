"use client";

import { useEffect, useState } from "react";

/**
 * Keeps an element mounted for `ms` after it closes so its exit can play. `shown` flips two frames after
 * `open`, which is what lets a CSS transition run from the closed style to the open one.
 */
export function usePresence(open: boolean, ms: number) {
  const [done, setDone] = useState(!open);
  const [shown, setShown] = useState(false);
  // opening again cancels a finished exit; this is a render-phase update, not an effect
  if (open && done) setDone(false);

  useEffect(() => {
    if (open) {
      let inner = 0;
      const outer = requestAnimationFrame(() => {
        inner = requestAnimationFrame(() => setShown(true));
      });
      return () => {
        cancelAnimationFrame(outer);
        cancelAnimationFrame(inner);
      };
    }
    const t = setTimeout(() => {
      setDone(true);
      setShown(false);
    }, ms);
    return () => clearTimeout(t);
  }, [open, ms]);

  return { mounted: open || !done, shown: open && shown };
}
