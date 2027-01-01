import type { IconName } from "@/components/platform/icon";
import type { Ability } from "@/lib/crew/access";

/** A page. `icon` is the Doop icon the command menu shows; the sidebar draws its own animated glyph (sidebar.tsx). */
export type NavEntry = { slug: string; label: string; icon: IconName; /** the letter after G */ key: string; /** what someone must be able to do for it to show */ takes?: Ability };
/** A row in the sidebar that folds its pages under it. `id` keeps its open state. */
export type NavGroup = { id: string; label: string; items: NavEntry[] };
export type NavItem = NavEntry | NavGroup;

export const isGroup = (i: NavItem): i is NavGroup => "items" in i;

/**
 * /admin's sidebar, in the order of the platform plan (DIRECTION.md, section 5): Inbox, Pipeline, Projects, Invoices,
 * Referrals, Outreach (Broadcasts, Social), Site (Content, Applications), Decisions, Analytics, System (Jobs,
 * Checks), and Settings at the bottom.
 */
const plan: NavItem[] = [
  { slug: "inbox", label: "Inbox", icon: "inbox", key: "i" },
  { slug: "pipeline", label: "Pipeline", icon: "pipeline", key: "p" },
  { slug: "projects", label: "Projects", icon: "board", key: "o" },
  { slug: "invoices", label: "Invoices", icon: "invoice", key: "v", takes: "money" },
  { slug: "referrals", label: "Referrals", icon: "referral", key: "r", takes: "money" },
  {
    id: "outreach",
    label: "Outreach",
    items: [
      { slug: "broadcasts", label: "Broadcasts", icon: "broadcast", key: "b", takes: "clients" },
      { slug: "social", label: "Social", icon: "social", key: "s" },
    ],
  },
  {
    id: "site",
    label: "Site",
    items: [
      { slug: "content", label: "Content", icon: "content", key: "c" },
      { slug: "applications", label: "Applications", icon: "application", key: "a" },
    ],
  },
  { slug: "decisions", label: "Decisions", icon: "decision", key: "d" },
  { slug: "analytics", label: "Analytics", icon: "analytics", key: "n", takes: "money" },
  {
    id: "system",
    label: "System",
    items: [
      { slug: "jobs", label: "Jobs", icon: "jobs", key: "j" },
      { slug: "checks", label: "Checks", icon: "checks", key: "k" },
    ],
  },
];

/** Pages that aren't built yet: they are in the plan above, and nowhere on the screen. Take one out when it works. */
const unbuilt = new Set(["content"]);

export const adminNav: NavItem[] = plan.flatMap((i): NavItem[] => {
  if (!isGroup(i)) return unbuilt.has(i.slug) ? [] : [i];
  const items = i.items.filter((e) => !unbuilt.has(e.slug));
  return items.length ? [{ ...i, items }] : [];
});

export const settingsNav: NavEntry = { slug: "settings", label: "Settings", icon: "settings", key: "e" };

export const allNav: NavEntry[] = [...adminNav.flatMap((i) => (isGroup(i) ? i.items : [i])), settingsNav];
export const navBySlug = new Map(allNav.map((e) => [e.slug, e]));

/** The cookie that keeps each person's sidebar folded or not. The /admin layout reads it, so a folded sidebar never flashes open. */
export const RAIL_COOKIE = "pf-side";
