import type { IconName } from "@/components/platform/icon";

export type NavEntry = { slug: string; label: string; icon: IconName; /** the letter after G */ key: string };
export type NavSection = { label?: string; items: NavEntry[] };

/** /admin's sidebar, in the order drawn on the Doop frame "A2 Pipeline". */
export const adminNav: NavSection[] = [
  {
    items: [
      { slug: "inbox", label: "Inbox", icon: "inbox", key: "i" },
      { slug: "pipeline", label: "Pipeline", icon: "pipeline", key: "p" },
      { slug: "invoices", label: "Invoices", icon: "invoice", key: "v" },
      { slug: "referrals", label: "Referrals", icon: "referral", key: "r" },
    ],
  },
  {
    label: "Outreach",
    items: [
      { slug: "broadcasts", label: "Broadcasts", icon: "broadcast", key: "b" },
      { slug: "social", label: "Social", icon: "social", key: "s" },
    ],
  },
  {
    label: "Site",
    items: [
      { slug: "content", label: "Content", icon: "content", key: "c" },
      { slug: "applications", label: "Applications", icon: "application", key: "a" },
      { slug: "decisions", label: "Decisions", icon: "decision", key: "d" },
      { slug: "analytics", label: "Analytics", icon: "analytics", key: "n" },
    ],
  },
  {
    label: "System",
    items: [
      { slug: "jobs", label: "Jobs", icon: "jobs", key: "j" },
      { slug: "checks", label: "Checks", icon: "checks", key: "k" },
    ],
  },
];

export const settingsNav: NavEntry = { slug: "settings", label: "Settings", icon: "settings", key: "e" };

export const allNav: NavEntry[] = [...adminNav.flatMap((s) => s.items), settingsNav];
export const navBySlug = new Map(allNav.map((e) => [e.slug, e]));

/** The cookie that keeps each person's sidebar folded or not. The /admin layout reads it, so a folded sidebar never flashes open. */
export const RAIL_COOKIE = "pf-side";
