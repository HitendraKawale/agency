"use client";

import { Menu } from "@base-ui/react/menu";
import { pfPortal } from "@/components/platform/fonts";
import { Icon } from "@/components/platform/icon";
import { Avatar } from "@/components/platform/primitives";
import type { Crew } from "@/lib/platform/pipeline";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** what it opens beside: the focused row (A), or the peek's Owner row */
  anchor: Element | null;
  crew: readonly Crew[];
  /** the owner now, ticked; undefined when the selection has several */
  current: string | null | undefined;
  onPick: (ownerId: string | null) => void;
};

/**
 * Set owner (A): the crew, then Nobody. One owner per project (DIRECTION.md, video row 2). The items stay
 * where they are, the current one ticked.
 */
export function OwnerPicker({ open, onOpenChange, anchor, crew, current, onPick }: Props) {
  const value = current === undefined ? undefined : (current ?? "");
  return (
    <Menu.Root open={open} onOpenChange={onOpenChange}>
      <Menu.Portal>
        <Menu.Positioner anchor={anchor} side="bottom" align="end" sideOffset={6} collisionPadding={8} {...pfPortal}>
          <Menu.Popup className="pf-pop pop pop-menu" aria-label="Set owner">
            <Menu.RadioGroup value={value} onValueChange={(v) => onPick(v === "" ? null : String(v))}>
              {crew.map((c) => (
                <Menu.RadioItem key={c.id} value={c.id} className="option">
                  <Avatar initials={c.initials} />
                  <span className="grow">{c.name}</span>
                  <Menu.RadioItemIndicator>
                    <Icon name="check" />
                  </Menu.RadioItemIndicator>
                </Menu.RadioItem>
              ))}
              <Menu.RadioItem value="" className="option">
                <span className="pf-owner-none" />
                <span className="grow">Nobody</span>
                <Menu.RadioItemIndicator>
                  <Icon name="check" />
                </Menu.RadioItemIndicator>
              </Menu.RadioItem>
            </Menu.RadioGroup>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
