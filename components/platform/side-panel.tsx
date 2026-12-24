"use client";

import type { ReactNode } from "react";
import { usePresence } from "@/components/platform/pipeline/use-presence";
import { Tip } from "@/components/platform/tooltip";
import { table } from "@/lib/platform/motion";

/**
 * The column on the right: a project's peek, a thread, a client's details. It is only there when something is open. It
 * pushes in from the edge and the page ends where it begins (motion.css); closing, it keeps what it showed until it
 * has gone. Each page's column has its own width, by `kind`.
 */
export function SidePanel({ open, kind, children }: { open: boolean; kind: "peek" | "thread" | "details"; children: ReactNode }) {
  const at = usePresence(open, table.peek);
  return (
    <div className="pf-side-slot" data-kind={kind} data-open={at.shown && open} inert={!open}>
      {at.mounted && children}
    </div>
  );
}

/** Opens and closes the right-hand column. The sidebar's fold button, mirrored: its panel fills as the column opens. */
export function DetailsButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const label = open ? "Hide details" : "Show details";
  return (
    <Tip label={label} keys={["]"]}>
      <button type="button" className="ib pf-details-btn" data-pf="IconButton" aria-label={label} aria-expanded={open} onClick={onToggle}>
        <svg viewBox="0 0 256 256" fill="currentColor" aria-hidden>
          <path
            fillRule="evenodd"
            d="M48,40H208a24,24,0,0,1,24,24V192a24,24,0,0,1-24,24H48a24,24,0,0,1-24-24V64A24,24,0,0,1,48,40ZM50,56H206a10,10,0,0,1,10,10V190a10,10,0,0,1-10,10H50a10,10,0,0,1-10-10V66A10,10,0,0,1,50,56Z"
          />
          <rect x="144" y="72" width="56" height="112" rx="4" />
        </svg>
      </button>
    </Tip>
  );
}
