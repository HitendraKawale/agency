"use client";

// Display options are kept per person (DIRECTION.md, "Project favicons and sorting"). Until sign-in exists
// that means this browser. The server renders the defaults; a stored choice applies right after hydration.
import { useCallback, useSyncExternalStore } from "react";
import { defaultDisplay, parseDisplay, type Display } from "@/lib/platform/pipeline";

const KEY = "blank.platform.pipeline.display";
const listeners = new Set<() => void>();
let cache: { raw: string | null; value: Display } = { raw: null, value: defaultDisplay };

function read(): Display {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return cache.value;
  }
  if (raw === cache.raw) return cache.value;
  let value = defaultDisplay;
  try {
    value = raw ? parseDisplay(JSON.parse(raw)) : defaultDisplay;
  } catch {
    value = defaultDisplay;
  }
  cache = { raw, value };
  return value;
}

function write(next: Display) {
  const raw = JSON.stringify(next);
  cache = { raw, value: next };
  try {
    localStorage.setItem(KEY, raw);
  } catch {
    // storage is blocked: the choice holds for this tab
  }
  for (const l of listeners) l();
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
};

export function useDisplay(): [Display, (patch: Partial<Display> | ((d: Display) => Display)) => void, () => void] {
  const display = useSyncExternalStore(subscribe, read, () => defaultDisplay);
  const update = useCallback((patch: Partial<Display> | ((d: Display) => Display)) => {
    const now = read();
    write(typeof patch === "function" ? patch(now) : { ...now, ...patch });
  }, []);
  const reset = useCallback(() => write(defaultDisplay), []);
  return [display, update, reset];
}
