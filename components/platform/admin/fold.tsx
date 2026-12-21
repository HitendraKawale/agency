"use client";

import { createContext, use, useCallback, useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Tip } from "@/components/platform/tooltip";
import { isTyping } from "./go-keys";
import { RAIL_COOKIE } from "./nav";

type Fold = { rail: boolean; toggle: () => void };
const FoldContext = createContext<Fold>({ rail: false, toggle: () => {} });

/** Whether the sidebar is folded to its rail of icons. */
export const useFold = () => use(FoldContext);

/**
 * Holds the sidebar's fold for the /admin layout, so the sidebar and the fold button in the work area agree.
 * `[` toggles it, as in Linear. The choice is each person's, kept in a cookie the layout reads (`rail`).
 */
export function FoldProvider({ rail: railAtLoad, children }: { rail: boolean; children: ReactNode }) {
  const [rail, setRail] = useState(railAtLoad);
  const toggle = useCallback(() => setRail((r) => !r), []);

  useEffect(() => {
    document.cookie = `${RAIL_COOKIE}=${rail ? "rail" : "open"}; path=/admin; max-age=31536000; samesite=lax`;
  }, [rail]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // a held key repeats keydown; only the first press counts
      if (e.key !== "[" || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTyping(e.target) || document.querySelector("[data-pf-modal]")) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  return <FoldContext value={{ rail, toggle }}>{children}</FoldContext>;
}

/**
 * Folds the sidebar, from the top left of the work area, beside the page's title. The icon is the sidebar
 * itself: the panel inside the frame narrows as the sidebar does, on the same curve, so it shows the state.
 * Hidden on phones, where the sidebar is a sheet.
 */
export function FoldButton() {
  const { rail, toggle } = useFold();
  const label = rail ? "Expand sidebar" : "Collapse sidebar";
  return (
    <Tip label={label} keys={["["]}>
      <button
        type="button"
        onClick={toggle}
        aria-label={label}
        aria-expanded={!rail}
        className="absolute left-3 top-2.5 z-10 grid size-7 place-items-center rounded-md text-faint transition-colors duration-150 hover:bg-raised hover:text-ink-1 max-md:hidden"
      >
        <svg viewBox="0 0 256 256" className="size-4" fill="currentColor" aria-hidden>
          <path
            fillRule="evenodd"
            d="M48,40H208a24,24,0,0,1,24,24V192a24,24,0,0,1-24,24H48a24,24,0,0,1-24-24V64A24,24,0,0,1,48,40ZM50,56H206a10,10,0,0,1,10,10V190a10,10,0,0,1-10,10H50a10,10,0,0,1-10-10V66A10,10,0,0,1,50,56Z"
          />
          <rect
            x="56"
            y="72"
            width="56"
            height="112"
            rx="4"
            className={cn(
              "origin-left transition-transform duration-[450ms] ease-expo [transform-box:fill-box] motion-reduce:transition-none",
              rail && "scale-x-[0.28]",
            )}
          />
        </svg>
      </button>
    </Tip>
  );
}
