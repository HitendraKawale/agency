"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** How often a page asks for what changed while it is on screen. */
const EVERY_MS = 20_000;

/**
 * Reads the page's data again every 20 seconds and at once when you come back to the tab, while `on`: what the others in
 * the crew changed, or whether an email that goes on the next minute's tick has gone.
 */
export function useRefresh(on: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!on) return;
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const every = setInterval(refresh, EVERY_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(every);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [on, router]);
}
