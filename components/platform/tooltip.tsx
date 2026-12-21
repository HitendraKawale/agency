"use client";

import { Tooltip } from "@base-ui/react/tooltip";
import type { ReactElement, ReactNode } from "react";
import { tooltipGroup } from "@/lib/platform/motion";
import { pfPortal } from "./fonts";
import { Kbd } from "./primitives";

/**
 * One delay group for the whole platform (Linear video 11:30): the first tooltip waits, and while the
 * pointer keeps scanning across icon buttons the next ones appear at once.
 */
export function TooltipGroup({ children }: { children: ReactNode }) {
  return (
    <Tooltip.Provider delay={tooltipGroup.first} closeDelay={0} timeout={tooltipGroup.groupTimeout}>
      {children}
    </Tooltip.Provider>
  );
}

/** Every icon button gets one, with its key beside the label. The folded sidebar's items open theirs to the right. */
export function Tip({
  label,
  keys,
  side = "bottom",
  disabled,
  children,
}: {
  label: string;
  keys?: string[];
  side?: "bottom" | "right";
  /** keeps the trigger mounted but shows nothing, e.g. a sidebar item while its label is on screen */
  disabled?: boolean;
  children: ReactElement;
}) {
  return (
    <Tooltip.Root disabled={disabled}>
      <Tooltip.Trigger render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner side={side} sideOffset={side === "right" ? 10 : 6} {...pfPortal}>
          <Tooltip.Popup className="pf-tip tip">
            {label}
            {keys?.map((k) => <Kbd key={k} k={k} />)}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
