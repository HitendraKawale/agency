"use client";

import { useSyncExternalStore } from "react";
import { useHotkeys } from "react-hotkeys-hook";
import { isGoSequence } from "@/components/platform/admin/go-keys";

/** A menu, a dialog or the command menu has the keyboard: the page under it must not answer. */
const overlayOpen = () => document.querySelector('[role="menu"], [data-pf-modal]') !== null;

/**
 * A page's own shortcut. It stays quiet inside a text field, while a menu or dialog is open, and for the letter
 * after G, so G then A goes to Applications and never also approves something. `enabled` turns it off for longer.
 */
export function useKey(combo: string, fn: (e: KeyboardEvent) => void, deps: unknown[], enabled = true) {
  useHotkeys(
    combo,
    (e) => {
      if (isGoSequence(e) || overlayOpen()) return;
      fn(e);
    },
    { enabled, enableOnFormTags: false },
    deps,
  );
}

const PHONE = "(max-width: 899px)";

/** Below 900px a peek is a sheet over the page, not a column beside it (the same line shell.css draws). */
export function useIsPhone() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(PHONE);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(PHONE).matches,
    () => false,
  );
}
