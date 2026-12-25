// Something the crew decided and why (A14): the shapes the pages draw and the pure functions behind the list. Anyone in the
// crew writes one and comments; only its author or an admin edits or decides it (`mayChange`, asked again in write.ts).
import type { GlyphState } from "@/components/platform/status-glyph";
import { isAdmin, may, withoutTypedAmounts, type Access } from "@/lib/crew/access";
import type { Crew } from "@/lib/platform/pipeline";

export type State = "open" | "decided" | "replaced";
export const stateLabel: Record<State, string> = { open: "Open", decided: "Decided", replaced: "Replaced" };
export const stateGlyph: Record<State, GlyphState> = { open: "proposal", decided: "accepted", replaced: "closed" };

/** The most each part can hold. */
export const LIMITS = { title: 120, context: 6000, decided: 6000, consequences: 6000, comment: 2000 } as const;
export type Words = { title: string; context: string; decided: string; consequences: string };
export const parts = [
  { id: "context", label: "Context" },
  { id: "decided", label: "Decision" },
  { id: "consequences", label: "Consequences" },
] as const;

export type Comment = { id: number; author: Crew; body: string; atIso: string };
export type Linked = { id: number; title: string; state: State };
export type Decision = Words & {
  id: number;
  /** null when it is about the agency */
  project: { id: string; name: string } | null;
  state: State;
  rev: number;
  author: Crew;
  atIso: string;
  decidedIso: string | null;
  decidedBy: string | null;
  updatedIso: string;
  /** someone other than its author has changed its words */
  edited: boolean;
  /** prices were taken out of it for whoever is reading */
  stripped?: boolean;
  comments: Comment[];
  /** the newer one that replaces it, or will once it is decided */
  newer: Linked | null;
  /** what this one replaces, or will */
  older: Linked[];
};
export type About = { id: string; name: string };
export type DecisionsData = { decisions: Decision[]; /** what a decision can be about besides the agency */ projects: About[]; nowIso: string; live: boolean };

type Me = { id: string } & Access;

/** Its author, or an admin. Not an author who reads it without its prices, who would save it back without them. */
export const mayChange = (d: { author: { id: string }; stripped?: boolean }, me: { id: string } & Pick<Access, "role">) => isAdmin(me) || (d.author.id === me.id && !d.stripped);

/** Its words as `me` may read them, and whether a price was taken out. An author reads their own, until someone else has changed them. */
export function wordsFor(d: Words & { author: { id: string }; edited: boolean }, me: Me): Words & { stripped: boolean } {
  const { title, context, decided, consequences } = d;
  const words = { title, context, decided, consequences };
  if (may(me, "money") || (d.author.id === me.id && !d.edited)) return { ...words, stripped: false };
  const seen = { title: withoutTypedAmounts(title), context: withoutTypedAmounts(context), decided: withoutTypedAmounts(decided), consequences: withoutTypedAmounts(consequences) };
  return { ...seen, stripped: seen.title !== title || seen.context !== context || seen.decided !== decided || seen.consequences !== consequences };
}

/** A decision as `me` may read it. Someone who may not see prices gets it without them, except in their own words. */
export function readableBy(d: Decision, me: Me): Decision {
  if (may(me, "money")) return d;
  const link = (l: Linked): Linked => ({ ...l, title: withoutTypedAmounts(l.title) });
  return {
    ...d,
    ...wordsFor(d, me),
    comments: d.comments.map((c) => ({ ...c, body: c.author.id === me.id ? c.body : withoutTypedAmounts(c.body) })),
    newer: d.newer && link(d.newer),
    older: d.older.map(link),
  };
}

export const views = [
  { id: "all", label: "All" },
  { id: "open", label: "Open" },
] as const;
export type View = (typeof views)[number]["id"];
export const parseView = (v: string | string[] | undefined): View => views.find((x) => x.id === v)?.id ?? "all";

const order: Record<State, number> = { open: 0, decided: 1, replaced: 2 };
export const AGENCY = "BLANK";

/** By what they are about: the agency, then projects by name. Inside each, open first, then the last touched. */
export function groupsOf(all: readonly Decision[], view: View): { id: string; label: string; rows: Decision[] }[] {
  const groups = new Map<string, { id: string; label: string; rows: Decision[] }>();
  for (const d of all) {
    if (view === "open" && d.state !== "open") continue;
    const id = d.project?.id ?? "";
    const g = groups.get(id) ?? { id, label: d.project?.name ?? AGENCY, rows: [] };
    g.rows.push(d);
    groups.set(id, g);
  }
  for (const g of groups.values()) g.rows.sort((a, b) => order[a.state] - order[b.state] || b.updatedIso.localeCompare(a.updatedIso));
  return [...groups.values()].sort((a, b) => Number(a.id !== "") - Number(b.id !== "") || a.label.localeCompare(b.label));
}

/** A row's second line: what it replaces or is replaced by, else what was decided, else why it is asked. */
export function lineOf(d: Decision): string {
  if (d.newer) return d.state === "replaced" ? `Replaced by ${d.newer.title}` : `${d.newer.title} is open to replace it`;
  return (d.decided || d.context).split("\n").find((l) => l.trim())?.trim() ?? "";
}
