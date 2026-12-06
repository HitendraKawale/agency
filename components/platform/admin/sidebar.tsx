"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "@/lib/auth/client";
import { useFavorites } from "@/lib/platform/favorites";
import { Button, IconButton } from "@/components/platform/button";
import { openCommandMenu } from "@/components/platform/command-menu";
import { Icon } from "@/components/platform/icon";
import { Avatar, ProjectIcon, SectionLabel } from "@/components/platform/primitives";
import { adminNav, settingsNav, type NavEntry } from "./nav";

export type SidebarUser = { name: string; initials: string };
/** a figure beside a page's name, keyed by its slug: the Inbox shows how many items are yours */
export type NavCounts = Partial<Record<string, number>>;

/**
 * /admin's sidebar. It sits on the ground and stays dimmer than the work area (DIRECTION.md, rule 2). The
 * current page is the raised item. Favorites appear under the first group once a project is pinned.
 */
export function Sidebar({ user, counts }: { user: SidebarUser; counts?: NavCounts }) {
  return (
    <aside className="pf-side" aria-label="Sidebar">
      <div className="pf-brand">
        <Wordmark />
        <IconButton icon="search" label="Search" keys={["⌘", "K"]} onClick={openCommandMenu} />
      </div>
      <NavList counts={counts} />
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
      <Avatar initials={user.initials} />
      <span className="pf-grow">{user.name}</span>
      <Button tone="ghost" onClick={() => void signOut()}>
        Sign out
      </Button>
    </div>
  );
}

/** Every page link, Favorites, and Settings pushed to the bottom. `onNavigate` lets a sheet close itself. */
export function NavList({ onNavigate, counts }: { onNavigate?: () => void; counts?: NavCounts }) {
  const pathname = usePathname();
  const favorites = useFavorites();
  return (
    <nav aria-label="Pages" style={{ display: "contents" }}>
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
            />
          ))}
          {i === 0 && favorites.length > 0 && (
            <>
              <div className="pf-gap" />
              <SectionLabel>Favorites</SectionLabel>
              {favorites.map((f) => (
                <Link
                  key={f.id}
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
              ))}
            </>
          )}
        </div>
      ))}
      <div className="pf-grow" />
      <NavLink entry={settingsNav} active={pathname === `/admin/${settingsNav.slug}`} onNavigate={onNavigate} />
    </nav>
  );
}

function NavLink({ entry, active, onNavigate, count }: { entry: NavEntry; active: boolean; onNavigate?: () => void; count?: number }) {
  return (
    <Link
      href={`/admin/${entry.slug}`}
      className="ni"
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
  );
}
