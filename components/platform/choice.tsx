"use client";

import { Menu } from "@base-ui/react/menu";
import { pfPortal } from "@/components/platform/fonts";
import { Icon } from "@/components/platform/icon";

/** A compact dropdown: the trigger shows the current value, the menu opens from it. */
export function Choice({
  value,
  label,
  name,
  align = "end",
  closeOnPick = false,
  options,
  onChange,
}: {
  value: string;
  label: string;
  /** what it sets, for screen readers, where no visible label is tied to it */
  name?: string;
  align?: "start" | "end";
  /** close the menu once something is picked, as a form's select does; Display options leaves it open */
  closeOnPick?: boolean;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <Menu.Root>
      <Menu.Trigger className="sel" data-pf="Select" aria-label={name && `${name}: ${label}`}>
        <span className="selv">{label}</span>
        <svg viewBox="0 0 24 24" aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align={align} sideOffset={6} {...pfPortal}>
          <Menu.Popup className="pf-pop pop pop-menu">
            <Menu.RadioGroup value={value} onValueChange={(v) => onChange(String(v))}>
              {options.map((o) => (
                <Menu.RadioItem key={o.value} value={o.value} className="option" closeOnClick={closeOnPick}>
                  <span className="grow">{o.label}</span>
                  <Menu.RadioItemIndicator>
                    <Icon name="check" />
                  </Menu.RadioItemIndicator>
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
