"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { allNav } from "./nav";

const WINDOW_MS = 1000;

/** True while the user is typing somewhere a letter key is text. */
export const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/**
 * G then a letter goes to a page (DIRECTION.md, key grammar). The second key has one second to arrive.
 * Mounted once, in the /admin layout.
 */
export function GoKeys() {
  const router = useRouter();
  useEffect(() => {
    let armedAt = 0;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target) || document.querySelector("[data-pf-modal]")) return;
      const k = e.key.toLowerCase();
      if (armedAt && Date.now() - armedAt < WINDOW_MS) {
        armedAt = 0;
        const hit = allNav.find((n) => n.key === k);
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
  }, [router]);
  return null;
}
