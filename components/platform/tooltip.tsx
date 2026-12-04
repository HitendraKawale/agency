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

/** Every icon button gets one, with its key beside the label. */
export function Tip({ label, keys, children }: { label: string; keys?: string[]; children: ReactElement }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner side="bottom" sideOffset={6} {...pfPortal}>
          <Tooltip.Popup className="pf-tip tip">
            {label}
            {keys?.map((k) => <Kbd key={k} k={k} />)}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
