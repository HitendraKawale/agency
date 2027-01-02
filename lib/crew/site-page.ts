// What /people says about someone in the crew, as the form in Settings holds it (components/platform/settings/people-page.tsx)
// and as it is kept. Pure, so the form, the server and the page share one set of links and limits.
import { groups } from "@/content/people";

export type Group = (typeof groups)[number];
/** the links a person can have, in the order /people shows them; each takes an address on `host`, or any for their own site */
export const siteLinks = [
  { label: "Site", name: "Website", host: null },
  { label: "LinkedIn", name: "LinkedIn", host: "linkedin.com" },
  { label: "X", name: "X", host: "x.com" },
  { label: "GitHub", name: "GitHub", host: "github.com" },
] as const;
export type LinkLabel = (typeof siteLinks)[number]["label"];
export type SiteLinks = Partial<Record<LinkLabel, string>>;

/** What the page says; `group` is null until they pick one. */
export type SiteWords = { name: string; role: string; group: Group | null; links: SiteLinks };
export type SitePage = SiteWords & { portrait: string | null; listed: boolean };

export const SITE_LIMITS = { name: 40, role: 48, link: 200 } as const;

/** Where a page finds a portrait, or null for none. */
export const portraitPath = (hash: string | null | undefined) => (hash ? `/portraits/${hash}.webp` : null);

const tidy = (text: string) => text.normalize("NFC").replace(/[\p{Cc}\s]+/gu, " ").trim();

/** `typed` as the https address it means, "" for nothing typed, or null when it can't be one on `host`. */
export function linkOf(typed: string, host: string | null): string | null {
  const text = typed.trim();
  if (!text) return "";
  if (text.length > SITE_LIMITS.link) return null;
  const url = URL.parse(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text.replace(/^http:/i, "https:") : `https://${text}`);
  if (!url || url.protocol !== "https:" || url.username || url.password || !/^[^.].*\.[a-z0-9-]{2,}$/i.test(url.hostname)) return null;
  if (host && url.hostname !== host && !url.hostname.endsWith(`.${host}`)) return null;
  // a bare domain reads better without the slash URL adds
  return url.pathname === "/" && !url.search && !url.hash ? url.origin : url.href;
}

/** What was typed, made ready to keep, or the sentence that says what to fix. */
export function checkWords(given: { name: string; role: string; group: string | null; links: Readonly<Record<string, string>> }): SiteWords | string {
  const name = tidy(given.name);
  const role = tidy(given.role);
  if (!name) return "The page needs a name.";
  if (!role) return "The page needs a role.";
  if (name.length > SITE_LIMITS.name || role.length > SITE_LIMITS.role) return "That's too long for the page.";
  const links: SiteLinks = {};
  for (const { label, name: called, host } of siteLinks) {
    const href = linkOf(given.links[label] ?? "", host);
    if (href === null) return host ? `The ${called} link has to be on ${host}.` : "That website address doesn't look right.";
    if (href) links[label] = href;
  }
  return { name, role, group: groups.find((g) => g === given.group) ?? null, links };
}

export const sameWords = (a: SiteWords, b: SiteWords) => a.name === b.name && a.role === b.role && a.group === b.group && siteLinks.every(({ label }) => (a.links[label] ?? "") === (b.links[label] ?? ""));

/** The links as /people lists them. */
export const linkList = (links: SiteLinks) => siteLinks.flatMap(({ label }) => (links[label] ? [{ label, href: links[label] }] : []));
