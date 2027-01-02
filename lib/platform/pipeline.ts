// The Pipeline's data model and the pure functions behind its list: filter, order, group, total.
// The step is computed by the server (DIRECTION.md, A2), so nothing here sets it; a row arrives with one.
import type { GlyphState } from "@/components/platform/status-glyph";
import type { Quiet } from "@/lib/chase/clock";
import { shortDate } from "@/lib/platform/format";

export const steps = ["request", "proposal", "revision", "accepted", "active", "paused", "closed"] as const;
export type Step = (typeof steps)[number];
/** A step a project is on while it is open; pausing or closing hides it, reopening brings it back. */
export type OpenStep = Exclude<Step, "paused" | "closed">;
export const isOpen = (step: Step): step is OpenStep => step !== "paused" && step !== "closed";

export const stepLabel: Record<Step, string> = {
  request: "Request",
  proposal: "Proposal sent",
  revision: "In revision",
  accepted: "Accepted",
  active: "Active",
  paused: "Paused",
  closed: "Closed",
};

/** A step's own glyph. A row can override it with `health` ("At risk", "Late"). */
export const stepGlyph: Record<Step, GlyphState> = {
  request: "request",
  proposal: "proposal",
  revision: "revision",
  accepted: "accepted",
  active: "active",
  paused: "paused",
  closed: "closed",
};

export type Crew = { id: string; name: string; initials: string };

/** One activity line. `id` is the stored line's; the fixtures have none and are keyed by date, text and place. */
export type ActivityEntry = { id?: number; initials: string; text: string; whenIso: string; quote?: string };

/** A React key for an activity line: the same action twice on one day (share, unshare, share) is two lines. */
export const activityKey = (a: ActivityEntry, index: number) => (a.id !== undefined ? `a${a.id}` : `${a.whenIso}-${a.text}-${index}`);

/** A phase as a list shows it: what was agreed, and how far it is. `asked` while the client has it to approve. */
export type RowPhase = { id: string; name: string; state: "done" | "now" | "next"; startIso: string | null; endIso: string | null; /** the end that was agreed, when it has moved */ wasIso?: string; approvedIso?: string; asked?: boolean };
/** How the crew last said the work is, in their words, and the day they said it. */
export type RowHealth = { state: "ontrack" | "atrisk" | "late" | "stale"; sinceIso: string; body?: string; author?: string };
/** What we do first when two need us on one day. Normal is none of these. The crew's own opinion: never in /c or an email. */
export const urgencies = ["urgent", "high", "normal", "low"] as const;
export type Urgency = (typeof urgencies)[number];
export const urgencyLabel: Record<Urgency, string> = { urgent: "Urgent", high: "High", normal: "Normal", low: "Low" };

export type PipelineRow = {
  id: string;
  /** one client can have several projects; sub-grouping by client folds them */
  clientId: string;
  name: string;
  summary: string;
  /** the peek's longer line under the name; falls back to the summary */
  description?: string;
  step: Step;
  /** on a paused or closed project, the step it had reached; what the ten steps tick (lib/platform/lifecycle.ts) */
  reached?: OpenStep;
  /** "At risk" or "Late" replaces the step glyph on an active project */
  health?: "atrisk" | "late";
  /** on an active project, "Phase 2 of 3, Build" (lib/work/plan.ts); the list says it in place of the summary */
  phase?: string;
  /** the agreed phases, once it is signed and the work is on */
  phases?: RowPhase[];
  said?: RowHealth;
  /** the day it goes live: what was told to the client, or the last phase's end */
  launchIso?: string;
  launched?: boolean;
  /** not stored yet, so only the sample rows have one */
  urgency?: Urgency;
  /** who has the next move: drives the "Needs us" and "Waiting on client" views */
  ball: "us" | "client";
  /** the day the crew deleted it; only the Deleted filter has such a row */
  deletedIso?: string;
  /** the day it was handed over (lib/handover); closing it then makes it Done */
  handedIso?: string;
  /** a state worth a chip, always shown with its word */
  flag?: { tone: "attention" | "bad"; label: string };
  /** how long its client has had the next move and what happens if they say nothing (lib/chase); only while they have it */
  wait?: Quiet;
  /** someone in the crew stopped that clock */
  held?: boolean;
  source: { label: string; referrer?: string };
  /** integer paise, excluding GST; null before a proposal exists */
  valuePaise: number | null;
  /** null until someone in the crew takes it */
  ownerId: string | null;
  /** `YYYY-MM-DD` on the India calendar */
  dueIso: string;
  activityIso: string;
  createdIso: string;
  /** a path to the stored icon, or null for the neutral tile */
  favicon: string | null;
  /** where the icon came from ("lumenclinics.in", "uploaded by Aryan"); the fixtures have none */
  iconSource?: string | null;
  /** who the client's contact added to the project (lib/projects/people.ts); Postgres only */
  people?: { name: string; email: string }[];
  /** `email` is where a client's sign-in link goes; the fixtures have none */
  contact: { name: string; role?: string; email?: string };
  /** proposal facts for the peek, once a proposal exists; it has a validity date only once it is sent */
  proposal?: { label: string; validUntilIso?: string };
  activity: ActivityEntry[];
  /** the stored row's version, sent back with an edit (lib/projects/edit.ts); fixtures have none */
  rev?: number;
  /** the day the crew shared it with its client in /c, null while it is crew-only; fixtures have none */
  sharedIso?: string | null;
  /** true when any project of this client is shared, so its contact can sign in */
  clientShared?: boolean;
  /** the day the client's contact last signed in, if ever */
  clientSignedInIso?: string | null;
};

/** `live` is true when the rows come from Postgres and can be edited; the fixtures are read-only. */
export type PipelineData = { rows: PipelineRow[]; crew: Crew[]; todayIso: string; live: boolean };

export const views = [
  { id: "all", label: "All" },
  { id: "needs-us", label: "Needs us" },
  { id: "waiting", label: "Waiting on client" },
] as const;
export type ViewId = (typeof views)[number]["id"];

export function parseView(v: string | string[] | undefined): ViewId {
  return views.find((x) => x.id === v)?.id ?? "all";
}

export function inView(row: PipelineRow, view: ViewId): boolean {
  return view === "all" || (view === "needs-us" ? row.ball === "us" || row.health === "late" || row.health === "atrisk" : row.ball === "client");
}

// ---- Display options (Shift V) --------------------------------------------------------------------

export const groupings = ["step", "owner", "source", "client", "none"] as const;
export type Grouping = (typeof groupings)[number];
export const groupingLabel: Record<Grouping, string> = { step: "Step", owner: "Owner", source: "Source", client: "Client", none: "None" };

export const orderings = ["deadline", "value", "activity", "created"] as const;
export type Ordering = (typeof orderings)[number];
export const orderingLabel: Record<Ordering, string> = {
  deadline: "Next deadline",
  value: "Value",
  activity: "Last activity",
  created: "Created",
};

export const properties = ["favicon", "source", "value", "owner", "deadline", "activity", "linear", "referrer"] as const;
export type Property = (typeof properties)[number];
export const propertyLabel: Record<Property, string> = {
  favicon: "Favicon",
  source: "Source",
  value: "Value",
  owner: "Owner",
  deadline: "Next deadline",
  activity: "Last activity",
  linear: "Linear",
  referrer: "Referrer",
};

export const layouts = ["list", "board"] as const;
export type Layout = (typeof layouts)[number];

export type Display = {
  layout: Layout;
  grouping: Grouping;
  subGrouping: "none" | "client";
  ordering: Ordering;
  showClosed: boolean;
  showEmptyGroups: boolean;
  properties: Record<Property, boolean>;
};

export const defaultDisplay: Display = {
  layout: "board",
  grouping: "step",
  subGrouping: "none",
  ordering: "deadline",
  showClosed: false,
  showEmptyGroups: false,
  properties: { favicon: true, source: true, value: true, owner: true, deadline: true, activity: false, linear: false, referrer: false },
};

/** Reads a stored value back into a valid Display; anything unknown falls back to the default. */
export function parseDisplay(raw: unknown): Display {
  const d = defaultDisplay;
  if (typeof raw !== "object" || raw === null) return d;
  const r = raw as Record<string, unknown>;
  const pick = <T extends string>(all: readonly T[], v: unknown, fallback: T): T => (all.includes(v as T) ? (v as T) : fallback);
  const p = typeof r.properties === "object" && r.properties !== null ? (r.properties as Record<string, unknown>) : {};
  return {
    layout: pick(layouts, r.layout, d.layout),
    grouping: pick(groupings, r.grouping, d.grouping),
    subGrouping: pick(["none", "client"] as const, r.subGrouping, d.subGrouping),
    ordering: pick(orderings, r.ordering, d.ordering),
    showClosed: typeof r.showClosed === "boolean" ? r.showClosed : d.showClosed,
    showEmptyGroups: typeof r.showEmptyGroups === "boolean" ? r.showEmptyGroups : d.showEmptyGroups,
    properties: Object.fromEntries(properties.map((k) => [k, typeof p[k] === "boolean" ? p[k] : d.properties[k]])) as Record<Property, boolean>,
  };
}

// ---- Grouping -------------------------------------------------------------------------------------

export type Lead = { kind: "glyph"; state: GlyphState } | { kind: "avatar"; initials: string } | null;

export type Group = {
  key: string;
  label: string;
  lead: Lead;
  rows: PipelineRow[];
  /** sum of the rows' values; null when no row has one */
  totalPaise: number | null;
};

const sumPaise = (rows: readonly PipelineRow[]): number | null => {
  const withValue = rows.filter((r) => r.valuePaise !== null);
  return withValue.length === 0 ? null : withValue.reduce((n, r) => n + (r.valuePaise ?? 0), 0);
};

const orderKey: Record<Ordering, (r: PipelineRow) => string | number> = {
  deadline: (r) => r.dueIso,
  value: (r) => -(r.valuePaise ?? -1),
  activity: (r) => -Date.parse(r.activityIso),
  created: (r) => -Date.parse(r.createdIso),
};

export function orderRows(rows: readonly PipelineRow[], ordering: Ordering): PipelineRow[] {
  const key = orderKey[ordering];
  return [...rows].sort((a, b) => {
    const [ka, kb] = [key(a), key(b)];
    return ka < kb ? -1 : ka > kb ? 1 : a.name.localeCompare(b.name);
  });
}

/** Closed after a handover: finished, and not a project that went quiet or fell through. */
export const isDone = (row: Pick<PipelineRow, "step" | "handedIso">): boolean => row.step === "closed" && row.handedIso !== undefined;
/** The step's word for one project. */
export const stepWord = (row: Pick<PipelineRow, "step" | "handedIso">): string => (isDone(row) ? "Done" : stepLabel[row.step]);

/** What a row says under or beside the name: how far the work is, or what it is about. */
export const rowLine = (row: PipelineRow): string => (isDone(row) && row.handedIso ? `Done, handed over ${shortDate(row.handedIso)}` : (row.phase ?? row.summary));

export function rowGlyph(row: PipelineRow): GlyphState {
  return row.health ?? (isDone(row) ? "done" : stepGlyph[row.step]);
}

/** The group of projects without an owner; its key is "". */
export const nobody = "Nobody has it";

/** Applies the view, the closed toggle, ordering and grouping. Group order follows the step order, the crew order or first appearance. */
export function buildGroups(data: PipelineData, view: ViewId, display: Display): Group[] {
  const rows = orderRows(
    data.rows.filter((r) => inView(r, view) && (display.showClosed || r.step !== "closed")),
    display.ordering,
  );
  const ownerOf = (r: PipelineRow) => data.crew.find((c) => c.id === r.ownerId);

  type Bucket = { key: string; label: string; lead: Lead };
  const bucketOf = (r: PipelineRow): Bucket => {
    switch (display.grouping) {
      case "step":
        return { key: r.step, label: stepLabel[r.step], lead: { kind: "glyph", state: stepGlyph[r.step] } };
      case "owner": {
        const o = ownerOf(r);
        return { key: r.ownerId ?? "", label: o?.name ?? nobody, lead: o ? { kind: "avatar", initials: o.initials } : null };
      }
      case "source":
        return { key: r.source.label, label: r.source.label, lead: null };
      case "client":
        return { key: r.clientId, label: r.name, lead: null };
      case "none":
        return { key: "all", label: "All projects", lead: null };
    }
  };

  const map = new Map<string, Group>();
  const all: Bucket[] =
    display.grouping === "step"
      ? steps.map((s) => ({ key: s, label: stepLabel[s], lead: { kind: "glyph", state: stepGlyph[s] } }))
      : display.grouping === "owner"
        ? data.crew.map((c) => ({ key: c.id, label: c.name, lead: { kind: "avatar", initials: c.initials } }))
        : [];
  for (const b of all) map.set(b.key, { ...b, rows: [], totalPaise: null });
  for (const r of rows) {
    const b = bucketOf(r);
    const g = map.get(b.key) ?? { ...b, rows: [], totalPaise: null };
    g.rows.push(r);
    map.set(b.key, g);
  }
  const groups = [...map.values()].map((g) => ({
    ...g,
    // clients with several projects sit together when sub-grouping by client
    rows: display.subGrouping === "client" ? subGroups(g.rows).flatMap((s) => s.rows) : g.rows,
    // a paused or closed project is out of play, so it adds nothing to the step's total
    totalPaise: display.grouping === "step" && (g.key === "paused" || g.key === "closed") ? null : sumPaise(g.rows),
  }));
  const closedHidden = display.grouping === "step" && !display.showClosed;
  return groups.filter((g) => (display.showEmptyGroups ? !(closedHidden && g.key === "closed") : g.rows.length > 0));
}

/** Rows that share a client inside one group, in order of first appearance. Used when sub-grouping by client. */
export function subGroups(rows: readonly PipelineRow[]): { clientId: string; name: string; rows: PipelineRow[] }[] {
  const map = new Map<string, { clientId: string; name: string; rows: PipelineRow[] }>();
  for (const r of rows) {
    const g = map.get(r.clientId) ?? { clientId: r.clientId, name: r.name, rows: [] };
    g.rows.push(r);
    map.set(r.clientId, g);
  }
  return [...map.values()];
}

/** Flat list of the rows in the order they appear on screen, for J/K and X. */
export const visibleOrder = (groups: readonly Group[]): PipelineRow[] => groups.flatMap((g) => g.rows);
