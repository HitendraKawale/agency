"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useMay } from "../access";
import { allNav } from "./nav";

const WINDOW_MS = 1000;

let armedAt = 0;
const consumed = new WeakSet<KeyboardEvent>();

/**
 * True when this key press is part of a G sequence (G armed, or this is the letter after it), so a page's
 * own single-letter keys (the Pipeline's I, A, B) leave it alone whichever listener runs first.
 */
export const isGoSequence = (e: KeyboardEvent) => consumed.has(e) || (armedAt !== 0 && Date.now() - armedAt < WINDOW_MS);

/** True while the user is typing somewhere a letter key is text. */
export const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/**
 * G then a letter goes to a page (DIRECTION.md, key grammar). The second key has one second to arrive.
 * Mounted once, in the /admin layout.
 */
export function GoKeys() {
  const router = useRouter();
  const [mayPrice, mayWrite] = [useMay("money"), useMay("clients")]; // what a page takes so far
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target) || document.querySelector("[data-pf-modal]")) return;
      const k = e.key.toLowerCase();
      if (armedAt && Date.now() - armedAt < WINDOW_MS) {
        armedAt = 0;
        consumed.add(e);
        const hit = allNav.find((n) => n.key === k && (!n.takes || (n.takes === "money" ? mayPrice : mayWrite)));
        if (hit) {
          e.preventDefault();
          router.push(`/admin/${hit.slug}`);
        }
      } else if (k === "g" && !e.shiftKey) {
        armedAt = Date.now();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, mayPrice, mayWrite]);
  return null;
}
