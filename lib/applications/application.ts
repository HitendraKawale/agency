// Someone who applied to work here (A13): the shapes the page draws and the pure functions behind its list. Any crew
// member reads and writes notes; moving one, giving it to someone and replying take "clients" (applications/actions.ts).
import type { GlyphState } from "@/components/platform/status-glyph";
import type { Crew } from "@/lib/platform/pipeline";

export const steps = ["new", "talking", "offer", "closed"] as const;
export type Step = (typeof steps)[number];
export const stepLabel: Record<Step, string> = { new: "New", talking: "Talking", offer: "Offer", closed: "Closed" };
export const stepGlyph: Record<Step, GlyphState> = { new: "request", talking: "active", offer: "proposal", closed: "closed" };
/** Where the peek's own button moves it; closing is in the step menu. */
export const nextStep: Record<Step, Step | null> = { new: "talking", talking: "offer", offer: null, closed: null };

export type Note = { id: number; author: Crew; body: string; atIso: string };
/** Our email to them. `id` is its outbox job's, because that row is the only place it is kept. */
export type Reply = { id: number; author: Crew; body: string; atIso: string; state: "sending" | "sent" | "failed" };

export type Application = {
  id: number;
  name: string;
  email: string;
  role: string;
  links: string;
  body: string;
  step: Step;
  ownerId: string | null;
  rev: number;
  atIso: string;
  notes: Note[];
  /** oldest first */
  replies: Reply[];
};

/** `live` is false with no database, where there is nothing to list. */
export type ApplicationsData = { applications: Application[]; crew: Crew[]; nowIso: string; live: boolean };

export const views = [
  { id: "all", label: "All" },
  { id: "mine", label: "Mine" },
] as const;
export type View = (typeof views)[number]["id"];
export const parseView = (v: string | string[] | undefined): View => views.find((x) => x.id === v)?.id ?? "all";

/** The list by step, newest first in each; a step with nobody in it is left out. */
export const groupsOf = (all: readonly Application[], view: View, me: string) =>
  steps
    .map((step) => ({ step, rows: all.filter((a) => a.step === step && (view === "all" || a.ownerId === me)).sort((a, b) => b.id - a.id) }))
    .filter((g) => g.rows.length > 0);

export type Change = { kind: "step"; step: Step } | { kind: "owner"; ownerId: string | null };
export const applyChange = (a: Application, c: Change): Application => (c.kind === "step" ? { ...a, step: c.step } : { ...a, ownerId: c.ownerId });

const BARE = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?:\/\S*)?$/i;

/**
 * What they typed under links, one piece at a time. Only an http or https address becomes a link, labelled with the
 * host it really goes to; "github.com/sam" gets https in front, and anything else stays as they wrote it.
 */
export function linksIn(text: string): { label: string; href: string | null }[] {
  return text
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((typed) => {
      const word = typed.replace(/^[(<"']+|[)>"'.;]+$/g, "");
      const url = /^https?:\/\//i.test(word) ? word : BARE.test(word) ? `https://${word}` : null;
      if (!url || !URL.canParse(url)) return { label: typed, href: null };
      const { protocol, host, pathname, href } = new URL(url);
      if (protocol !== "http:" && protocol !== "https:") return { label: typed, href: null };
      return { label: `${host.replace(/^www\./, "")}${pathname === "/" ? "" : pathname}`, href };
    });
}
