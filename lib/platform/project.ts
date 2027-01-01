// A project's own pages, the crew's (/admin/projects/<id>) and its client's (/c/<id>): the sections its sidebar lists, and what each one shows beyond what the
// Pipeline and the Client page already know.
import { addDays, daysBetween } from "@/lib/platform/format";
import type { Feeling, Piece, Side } from "@/lib/platform/desk";
import { portraitOf } from "@/lib/platform/portraits";
import type { PipelineRow } from "@/lib/platform/pipeline";
import type { GlyphState } from "@/components/platform/status-glyph";

export const sections = [
  { id: "overview", label: "Overview", key: "1" },
  { id: "contract", label: "Contract", key: "2" },
  { id: "activity", label: "Activity", key: "3" },
  { id: "calendar", label: "Calendar", key: "4" },
  { id: "money", label: "Money", key: "5" },
  { id: "site", label: "Site", key: "6" },
  { id: "files", label: "Files", key: "7" },
] as const;
export type SectionId = (typeof sections)[number]["id"];

export const sectionHref = (id: string, section: SectionId, side: Side = "crew") => `${side === "crew" ? "/admin/projects" : "/c"}/${id}${section === "overview" ? "" : `/${section}`}`;

/** Someone on a project. `photo` is theirs, the initials stand in without one. */
export type Person = { id: string; name: string; initials: string; photo?: string; /** where the face is in it, for a small circle */ face?: string; role: string };

/** One thing that happened. The history reads like a git graph: `main` is what the client has agreed to, and a piece of work is a branch off it. */
export type Commit = {
  id: string;
  text: string;
  detail?: string;
  picture?: { src: string; alt: string };
  who: string;
  whenIso: string;
  time?: string;
  branch: string;
  /** branches that leave from here */
  opens?: string[];
  /** the branch that comes back in here: the client said yes */
  merges?: string;
  /** what a message is about, and what came with it */
  about?: string;
  pieces?: Piece[];
  felt?: Feeling[];
  /** said large on the timeline: signed, paid, agreed */
  moment?: boolean;
  /** the crew's own: never sent to the client */
  inside?: boolean;
};
/** `lane` is its column in the graph; `state` colours a branch that is still open. */
export type Branch = { id: string; label: string; lane: 1 | 2; state?: "active" | "waiting" };

/** A stretch of days one person has. `ask` is a single day the client owes us something: files, or only their word. */
export type Task = { id: string; who: string; title: string; startIso: string; endIso: string; kind: "work" | "ask"; give?: "files" | "word"; /** what it holds up */ why?: string };

export type Problem = { id: string; title: string; where: string; state: "open" | "fixed"; seen: number; whenIso: string; who?: string; note?: string; /** who told us, when it was a person */ from?: string };
export type SiteFacts = {
  address: string;
  /** what it is now: "Staging" until the project is live */
  stage: string;
  days: { iso: string; visits: number; errors: number }[];
  sources: { name: string; visits: number }[];
  problems: Problem[];
};

export type ProjectFacts = {
  people: Person[];
  team: string[];
  stack: string[];
  shot?: { src: string; alt: string };
  liveIso: string | null;
  branches: Branch[];
  history: Commit[];
  tasks: Task[];
  site: SiteFacts | null;
};

/**
 * A stored project's people and history, from its Pipeline row. A line is the client's only when it carries their initials:
 * what an automation did is Blank's. Its days, site and stack aren't stored yet, so there are none.
 */
export function storedFacts(row: PipelineRow, crew: readonly { id: string; name: string; initials: string }[]): ProjectFacts {
  const initials = (name: string) => name.replace(/^(Dr|Mr|Mrs|Ms)\.?\s+/, "").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const client: Person = { id: "client", name: row.contact.name, initials: initials(row.contact.name), role: row.name };
  const people: Person[] = [...crew.map((c) => ({ ...c, ...portraitOf(c.id), role: "Crew" })), { id: "blank", name: "Blank", initials: "B", role: "Automatic" }, client];
  /** automations sign as B or BI; anyone else we can't place, who signed under another name or has left, keeps their initials */
  const author = (initials: string): Person => {
    const known = crew.some((c) => c.initials === initials) ? people.find((p) => p.initials === initials) : initials === client.initials ? client : ["B", "BI"].includes(initials) ? people.find((p) => p.id === "blank") : people.find((p) => p.id === `by-${initials}`);
    if (known) return known;
    const other = { id: `by-${initials}`, name: initials, initials, role: "" };
    people.push(other);
    return other;
  };
  return {
    people,
    team: row.ownerId ? [row.ownerId] : [],
    stack: [],
    liveIso: null,
    branches: [],
    history: row.activity.map((a, i) => ({ id: String(a.id ?? i), text: a.text, detail: a.quote, who: author(a.initials).id, whenIso: a.whenIso, branch: "main" })),
    tasks: [],
    site: null,
  };
}

/** A launch can't come before the work: it is the day agreed, or the day after the last task ends, whichever is later. */
export function goLive(agreedIso: string, tasks: readonly Task[]): string {
  const last = tasks.reduce((m, t) => (t.endIso > m ? t.endIso : m), "");
  const after = last ? addDays(last, 1) : agreedIso;
  return after > agreedIso ? after : agreedIso;
}

export const moveTask = (t: Task, by: number): Task => ({ ...t, startIso: addDays(t.startIso, by), endIso: addDays(t.endIso, by) });

/** 0 is Monday. */
export const weekday = (iso: string) => (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;

/** The Mondays of every week from `fromIso` to `toIso`. */
export function weeksBetween(fromIso: string, toIso: string): string[] {
  const first = addDays(fromIso, -weekday(fromIso));
  return Array.from({ length: Math.floor(daysBetween(first, toIso) / 7) + 1 }, (_, i) => addDays(first, i * 7));
}

export type Bar = { task: Task; from: number; to: number; row: number; starts: boolean; ends: boolean };
/** The tasks that touch a week, as columns 0 to 6, each on the first row where it fits. */
export function barsOf(week: string, tasks: readonly Task[]): Bar[] {
  const end = addDays(week, 6);
  const rows: number[] = [];
  return tasks
    .filter((t) => t.startIso <= end && t.endIso >= week)
    .sort((a, b) => a.startIso.localeCompare(b.startIso) || b.endIso.localeCompare(a.endIso))
    .map((task) => {
      const from = Math.max(0, daysBetween(week, task.startIso));
      const to = Math.min(6, daysBetween(week, task.endIso));
      let row = rows.findIndex((last) => last < from);
      if (row < 0) row = rows.length;
      rows[row] = to;
      return { task, from, to, row, starts: task.startIso >= week, ends: task.endIso <= end };
    });
}

/** A branch's stretch of the history, newest first: the row it left main at, and the row it came back at or got to. */
export type Stretch = { branch: Branch; from: number; to: number; merged: boolean };
export function stretches(history: readonly Commit[], branches: readonly Branch[]): Stretch[] {
  return branches.flatMap((branch): Stretch[] => {
    const from = history.findIndex((c) => c.opens?.includes(branch.id));
    const merge = history.findIndex((c) => c.merges === branch.id);
    const to = merge >= 0 ? merge : history.findIndex((c) => c.branch === branch.id);
    return from >= 0 && to >= 0 && to < from ? [{ branch, from, to, merged: merge >= 0 }] : [];
  });
}

/** What makes the timeline stop and say it large: a branch leaving or coming back, a picture, or a moment marked as one. */
export const isMoment = (c: Commit) => Boolean(c.moment || c.opens || c.merges || c.picture);

export type Chapter = { name: string | null; startIso: string | null; endIso: string | null; approved: Commit | null; commits: Commit[] };
/**
 * The history by phase, newest first. What happened after a phase ended belongs to the one it led to, and what came before
 * the first is a chapter of its own. Without phases it is all one, with no name.
 */
export function chapters(history: readonly Commit[], phases: readonly { name: string; startIso: string; endIso: string }[]): Chapter[] {
  const plain = { name: null, startIso: null, endIso: null, approved: null };
  if (!phases.length) return history.length ? [{ ...plain, commits: [...history] }] : [];
  // -1 is before the first
  const at = (iso: string) => {
    if (iso < phases[0]!.startIso) return -1;
    const i = phases.findIndex((p) => iso <= p.endIso);
    return i < 0 ? phases.length - 1 : i;
  };
  const of = (i: number) => history.filter((c) => at(c.whenIso) === i);
  const all = phases.map((p, i): Chapter => ({ name: p.name, startIso: p.startIso, endIso: p.endIso, approved: of(i).find((c) => c.merges && c.text.includes(p.name)) ?? null, commits: of(i) })).reverse();
  return [...all, { ...plain, name: "Before we started", commits: of(-1) }].filter((c) => c.commits.length > 0);
}

/** How far apart two rows stand for the days between them, in px: a quiet month looks quiet, without a screen of nothing. */
export const quiet = (newerIso: string, olderIso: string) => Math.min(64, Math.max(0, daysBetween(olderIso, newerIso) - 1) * 7);

export const problemGlyph = (p: Problem): GlyphState => (p.state === "fixed" ? "done" : "failed");
