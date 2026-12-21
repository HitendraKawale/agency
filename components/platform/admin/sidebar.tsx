"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useReducedMotion } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { signOut } from "@/lib/auth/client";
import { useFavorites } from "@/lib/platform/favorites";
import { Button, IconButton } from "@/components/platform/button";
import { openCommandMenu } from "@/components/platform/command-menu";
import { Icon } from "@/components/platform/icon";
import { Avatar, ProjectIcon, SectionLabel } from "@/components/platform/primitives";
import { Tip } from "@/components/platform/tooltip";
import { useIconGesture } from "@/components/platform/use-icon-gesture";
import { isTyping } from "./go-keys";
import { adminNav, RAIL_COOKIE, settingsNav, type NavEntry } from "./nav";

export type SidebarUser = { name: string; initials: string };
/** a figure beside a page's name, keyed by its slug: the Inbox shows how many items are yours */
export type NavCounts = Partial<Record<string, number>>;

/**
 * /admin's sidebar. It sits on the ground and stays dimmer than the work area (DIRECTION.md, rule 2). The
 * current page is the raised item. Favorites appear under the first group once a project is pinned.
 *
 * Motion (lib/platform/motion.ts, components/platform/motion.css): an item's icon acts out what it names when
 * the pointer rests on it; the raised fill slides to the new page; `[` folds the sidebar to a rail of icons.
 */
export function Sidebar({ user, counts, rail: railAtLoad = false }: { user: SidebarUser; counts?: NavCounts; rail?: boolean }) {
  const [rail, setRail] = useState(railAtLoad);
  const toggle = useCallback(() => {
    setRail((r) => {
      document.cookie = `${RAIL_COOKIE}=${r ? "open" : "rail"}; path=/admin; max-age=31536000; samesite=lax`;
      return !r;
    });
  }, []);

  // `[` folds and unfolds, as in Linear. A held key repeats keydown; only the first press counts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "[" || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTyping(e.target) || document.querySelector("[data-pf-modal]")) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  return (
    <aside className="pf-side" aria-label="Sidebar" data-rail={rail || undefined}>
      <div className="pf-brand">
        <Wordmark />
        <FoldButton rail={rail} onToggle={toggle} />
        <Gesture>
          <IconButton icon="search" label="Search" keys={["⌘", "K"]} onClick={openCommandMenu} />
        </Gesture>
      </div>
      <NavList counts={counts} rail={rail} />
      <UserRow user={user} />
    </aside>
  );
}

export function Wordmark() {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/platform/wordmark.svg" alt="Blank" />;
}

/** Who is signed in, and the way out. */
export function UserRow({ user }: { user: SidebarUser }) {
  return (
    <div className="pf-user">
      <Avatar initials={user.initials} title={user.name} />
      <span className="pf-grow">{user.name}</span>
      <Button tone="ghost" onClick={() => void signOut()}>
        Sign out
      </Button>
    </div>
  );
}

/**
 * Every page link, Favorites, and Settings pushed to the bottom. `onNavigate` lets a sheet close itself.
 * In the rail the labels are hidden and each item's tooltip names it, with its G key.
 */
export function NavList({ onNavigate, counts, rail = false }: { onNavigate?: () => void; counts?: NavCounts; rail?: boolean }) {
  const pathname = usePathname();
  const favorites = useFavorites();
  return (
    <nav aria-label="Pages" style={{ display: "contents" }}>
      <NavFill watch={`${pathname} ${favorites.length} ${rail}`} />
      {adminNav.map((section, i) => (
        <div key={section.label ?? i} style={{ display: "contents" }}>
          {i > 0 && <div className="pf-gap" />}
          {section.label && <SectionLabel>{section.label}</SectionLabel>}
          {section.items.map((e) => (
            <NavLink
              key={e.slug}
              entry={e}
              // a client page sits under the Pipeline, unless it is pinned and its favorite is the active item
              active={pathname === `/admin/${e.slug}` || (e.slug === "pipeline" && pathname.startsWith("/admin/clients/") && !favorites.some((f) => pathname === `/admin/clients/${f.id}`))}
              onNavigate={onNavigate}
              count={counts?.[e.slug]}
              rail={rail}
            />
          ))}
          {i === 0 && favorites.length > 0 && (
            <>
              <div className="pf-gap" />
              <SectionLabel>Favorites</SectionLabel>
              {favorites.map((f) => (
                <Tip key={f.id} label={f.name} side="right" disabled={!rail}>
                  <Link
                    href={`/admin/clients/${f.id}`}
                    className="ni"
                    data-pf="NavItem"
                    data-active={pathname === `/admin/clients/${f.id}` ? "true" : "false"}
                    onClick={onNavigate}
                  >
                    <span className="nic">
                      <ProjectIcon src={f.favicon} />
                    </span>
                    <span className="nl">{f.name}</span>
                  </Link>
                </Tip>
              ))}
            </>
          )}
        </div>
      ))}
      <div className="pf-grow" />
      <NavLink entry={settingsNav} active={pathname === `/admin/${settingsNav.slug}`} onNavigate={onNavigate} rail={rail} />
    </nav>
  );
}

function NavLink({
  entry,
  active,
  onNavigate,
  count,
  rail,
}: {
  entry: NavEntry;
  active: boolean;
  onNavigate?: () => void;
  count?: number;
  rail: boolean;
}) {
  const reduce = useReducedMotion();
  const ref = useIconGesture<HTMLAnchorElement>(!reduce);
  return (
    <Tip label={entry.label} keys={["G", entry.key.toUpperCase()]} side="right" disabled={!rail}>
      <Link
        ref={ref}
        href={`/admin/${entry.slug}`}
        className="ni pf-g"
        data-pf="NavItem"
        data-active={active ? "true" : "false"}
        aria-current={active ? "page" : undefined}
        onClick={onNavigate}
      >
        <span className="nic">
          <Icon name={entry.icon} />
        </span>
        <span className="nl">{entry.label}</span>
        {count ? <span className="nc">{count}</span> : null}
      </Link>
    </Tip>
  );
}

/**
 * The raised fill behind the current page. It is one element that moves (a transform), so changing page
 * slides it from the old item to the new one instead of switching two backgrounds. It is measured from the
 * active item, in the sidebar or the phone's sheet, whichever holds the list.
 */
function NavFill({ watch }: { watch: string }) {
  // its own element finds the list: a parent's ref is not attached yet when a child's layout effect runs
  const ref = useRef<HTMLSpanElement>(null);
  const [box, setBox] = useState<{ y: number; h: number; x: number; r: number } | null>(null);
  // the first placement, and a return after no item was current, appear in place rather than slide
  const [still, setStill] = useState(true);

  useLayoutEffect(() => {
    const nav = ref.current?.parentElement;
    const holder = nav?.parentElement;
    if (!nav || !holder) return;
    const measure = () => {
      const a = nav.querySelector<HTMLElement>('.ni[data-active="true"]');
      const p = a?.offsetParent as HTMLElement | null | undefined;
      if (!a || !p) {
        setBox(null);
        setStill(true);
        return;
      }
      setBox({ y: a.offsetTop, h: a.offsetHeight, x: a.offsetLeft, r: p.clientWidth - a.offsetLeft - a.offsetWidth });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(holder);
    return () => ro.disconnect();
  }, [watch]);

  useEffect(() => {
    if (!box || !still) return;
    const id = requestAnimationFrame(() => setStill(false));
    return () => cancelAnimationFrame(id);
  }, [box, still]);

  return (
    <span
      ref={ref}
      className="pf-nav-fill"
      aria-hidden
      hidden={!box}
      data-still={still || undefined}
      style={box ? { top: 0, height: box.h, left: box.x, right: box.r, transform: `translateY(${box.y}px)` } : undefined}
    />
  );
}

/** Folds the sidebar. Its icon is the sidebar: the panel's edge moves in as the sidebar narrows. */
function FoldButton({ rail, onToggle }: { rail: boolean; onToggle: () => void }) {
  const label = rail ? "Expand sidebar" : "Collapse sidebar";
  return (
    <Tip label={label} keys={["["]} side={rail ? "right" : "bottom"}>
      <button type="button" className="ib pf-fold" data-pf="IconButton" aria-label={label} aria-expanded={!rail} onClick={onToggle}>
        <svg viewBox="0 0 24 24" aria-hidden>
          <rect width="18" height="18" x="3" y="3" rx="2" />
          <path className="pf-fold-edge" d="M9 3v18" />
        </svg>
      </button>
    </Tip>
  );
}

/** Lets an icon button's icon play its gesture too: the hook needs an element around the tooltip's trigger. */
function Gesture({ children }: { children: React.ReactNode }) {
  const reduce = useReducedMotion();
  const ref = useIconGesture<HTMLSpanElement>(!reduce);
  return (
    <span ref={ref} className="pf-g pf-g-wrap">
      {children}
    </span>
  );
}
