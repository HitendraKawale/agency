"use client";

import { Menu } from "@base-ui/react/menu";
import { Popover } from "@base-ui/react/popover";
import type { ReactNode, RefObject } from "react";
import { pfPortal } from "@/components/platform/fonts";
import { Icon, type IconName } from "@/components/platform/icon";
import { Button, IconButton } from "@/components/platform/button";
import { ToggleChip } from "@/components/platform/primitives";
import { Toggle } from "@/components/platform/toggle";
import {
  groupingLabel,
  groupings,
  orderingLabel,
  orderings,
  propertyLabel,
  properties,
  type Display,
  type Grouping,
  type Ordering,
} from "@/lib/platform/pipeline";

type Props = {
  display: Display;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (patch: Partial<Display> | ((d: Display) => Display)) => void;
  onReset: () => void;
  /** true while the popover was opened with Shift V: closing it then leaves focus on the list, so J, K and Space keep working */
  openedByKey: RefObject<boolean>;
};

/**
 * Display options (Shift V): grouping, sub-grouping, ordering, two toggles and the properties a row shows.
 * The same control sits on every list. Each person's choices are kept for them.
 */
export function DisplayOptions({ display, open, onOpenChange, onChange, onReset, openedByKey }: Props) {
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger render={<IconButton icon="display" label="Display options" keys={["Shift", "V"]} pressed={open} />} />
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="end" sideOffset={8} collisionPadding={8} {...pfPortal}>
          <Popover.Popup className="pf-pop pop pop-display" aria-label="Display options" finalFocus={() => !openedByKey.current}>
            <MenuRow icon="list" label="Grouping">
              <Choice
                value={display.grouping}
                label={groupingLabel[display.grouping]}
                options={groupings.map((g) => ({ value: g, label: groupingLabel[g] }))}
                onChange={(v) => onChange({ grouping: v as Grouping })}
              />
            </MenuRow>
            <MenuRow icon="pipeline" label="Sub-grouping">
              <Choice
                value={display.subGrouping}
                label={display.subGrouping === "client" ? "Client" : "None"}
                options={[
                  { value: "none", label: "None" },
                  { value: "client", label: "Client" },
                ]}
                onChange={(v) => onChange({ subGrouping: v === "client" ? "client" : "none" })}
              />
            </MenuRow>
            <MenuRow icon="clock" label="Ordering">
              <Choice
                value={display.ordering}
                label={orderingLabel[display.ordering]}
                options={orderings.map((o) => ({ value: o, label: orderingLabel[o] }))}
                onChange={(v) => onChange({ ordering: v as Ordering })}
              />
            </MenuRow>
            <MenuRow label="Closed projects">
              <Toggle label="Closed projects" on={display.showClosed} onChange={(showClosed) => onChange({ showClosed })} />
            </MenuRow>
            <MenuRow label="Empty groups">
              <Toggle label="Empty groups" on={display.showEmptyGroups} onChange={(showEmptyGroups) => onChange({ showEmptyGroups })} />
            </MenuRow>

            <p className="lbl">Properties</p>
            <div className="chips">
              {properties.map((p) => (
                <ToggleChip key={p} on={display.properties[p]} onToggle={() => onChange((d) => ({ ...d, properties: { ...d.properties, [p]: !d.properties[p] } }))}>
                  {propertyLabel[p]}
                </ToggleChip>
              ))}
            </div>

            <div className="pop-foot">
              <Button tone="ghost" onClick={onReset}>
                Reset
              </Button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function MenuRow({ icon, label, children }: { icon?: IconName; label: string; children: ReactNode }) {
  return (
    <div className="mr" data-pf="MenuRow">
      <span className="mri">{icon && <Icon name={icon} />}</span>
      <span className="mrl">{label}</span>
      <span className="mrc">{children}</span>
    </div>
  );
}

/** A compact dropdown: the trigger shows the current value, the menu opens from it. */
function Choice({ value, label, options, onChange }: { value: string; label: string; options: { value: string; label: string }[]; onChange: (value: string) => void }) {
  return (
    <Menu.Root>
      <Menu.Trigger className="sel" data-pf="Select">
        <span className="selv">{label}</span>
        <svg viewBox="0 0 24 24" aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={6} {...pfPortal}>
          <Menu.Popup className="pf-pop pop pop-menu">
            <Menu.RadioGroup value={value} onValueChange={(v) => onChange(String(v))}>
              {options.map((o) => (
                <Menu.RadioItem key={o.value} value={o.value} className="option">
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
