"use client";

import { LayoutGroup } from "motion/react";
import { usePathname } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { IconButton } from "@/components/platform/button";
import { MorphSheet } from "@/components/platform/morph-sheet";
import { ProjectNav, projectAt } from "./project-nav";
import { NavList, UserRow, type NavCounts, type SidebarUser } from "./sidebar";

/** Below 768px the sidebar is a sheet: the button at the top left grows into it. Choosing a page closes it. */
export function MobileNav({ user, counts }: { user: SidebarUser; counts?: NavCounts }) {
  const [open, setOpen] = useState(false);
  const project = projectAt(usePathname());
  const button = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  const origin = useCallback(() => button.current?.firstElementChild ?? null, []);
  return (
    <>
      <div className="pf-menu-btn" ref={button}>
        <IconButton icon="list" label="Pages" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} />
      </div>
      <MorphSheet open={open} onClose={close} origin={origin} label="Pages" className="pf-morph-nav">
        {/* its own group, so the selected fill never slides across from the hidden sidebar */}
        <LayoutGroup id="sheet">
          {project ? <ProjectNav id={project} onNavigate={close} /> : <NavList onNavigate={close} counts={counts} />}
        </LayoutGroup>
        <UserRow user={user} />
      </MorphSheet>
    </>
  );
}
