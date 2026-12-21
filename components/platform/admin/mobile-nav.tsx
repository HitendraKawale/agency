"use client";

import { Dialog } from "@base-ui/react/dialog";
import { LayoutGroup } from "motion/react";
import { useState } from "react";
import { pfPortal } from "@/components/platform/fonts";
import { IconButton } from "@/components/platform/button";
import { NavList, UserRow, type NavCounts, type SidebarUser } from "./sidebar";

/**
 * Below 768px the sidebar is a sheet: a button at the top left opens it, and it rises from the bottom
 * (table.sheet). Choosing a page closes it.
 */
export function MobileNav({ user, counts }: { user: SidebarUser; counts?: NavCounts }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <div className="pf-menu-btn">
        <Dialog.Trigger render={<IconButton icon="list" label="Pages" />} />
      </div>
      <Dialog.Portal>
        <Dialog.Backdrop className="pf-sheet-backdrop" />
        <div {...pfPortal}>
          <Dialog.Popup className="pf-sheet" aria-label="Pages" data-pf-modal>
            {/* its own group, so the selected fill never slides across from the hidden sidebar */}
            <LayoutGroup id="sheet">
              <NavList onNavigate={() => setOpen(false)} counts={counts} />
            </LayoutGroup>
            <UserRow user={user} />
          </Dialog.Popup>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
