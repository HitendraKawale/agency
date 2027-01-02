// A project's own pages, the crew's (/admin/projects/<id>) and its client's (/c/<id>): the sections its sidebar lists, and what each one shows beyond what the
// Pipeline and the Client page already know.
import { addDays, daysBetween } from "@/lib/platform/format";
import type { Feeling, Piece, Side } from "@/lib/platform/desk";
import type { Health, WorkPhase } from "@/lib/work/plan";
import type { GlyphState } from "@/components/platform/status-glyph";

/** What moves comes first, then what is looked up (`group`). `label` is the crew's word for it and `theirs` the client's; the id is its address. */
export const sections = [
  { id: "overview", label: "Overview", theirs: "Home", key: "1", group: "now" },
  { id: "calendar", label: "Work", theirs: "Progress", key: "2", group: "now" },
  { id: "activity", label: "Activity", theirs: "Activity", key: "3", group: "now" },
  { id: "contract", label: "Contract", theirs: "Contract", key: "4", group: "facts" },
  { id: "money", label: "Money", theirs: "Money", key: "5", group: "facts" },
  { id: "site", label: "Site", theirs: "Site", key: "6", group: "facts" },
  { id: "files", label: "Docs and files", theirs: "Files", key: "7", group: "facts" },
] as const;
export type SectionId = (typeof sections)[number]["id"];

export const sectionLabel = (id: SectionId, side: Side) => {
  const s = sections.find((x) => x.id === id)!;
  return side === "crew" ? s.label : s.theirs;
};

export const sectionHref = (id: string, section: SectionId, side: Side = "crew") => `${side === "crew" ? "/admin/projects" : "/c"}/${id}${section === "overview" ? "" : `/${section}`}`;

/** Someone on a project. `photo` is theirs, the initials stand in without one. */
export type Person = { id: string; name: string; initials: string; photo?: string; /** where the face is in it, for a small circle */ face?: string; role: string; /** nobody to put on a project: they have left, or it is an automation */ off?: boolean };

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
  /** the message this line is, on a stored project, whose lines and messages are numbered apart */
  says?: string;
  /** what a message is about, and what came with it */
  about?: string;
  pieces?: Piece[];
  /** the paper it is about, which opens from the line: a version of the contract, or an invoice */
  shows?: { kind: "version"; version: number } | { kind: "invoice"; id: number };
  felt?: Feeling[];
  /** how it was going, on a line that is an update */
  health?: Health;
  /** said large on the timeline: signed, paid, agreed */
  moment?: boolean;
  /** the crew's own: never sent to the client */
  inside?: boolean;
  /** the number of its stored line, for a reaction to it */
  line?: number;
};
/** `lane` is its column in the graph; `state` colours a branch that is still open. */
export type Branch = { id: string; label: string; lane: 1 | 2; state?: "active" | "waiting" };

/** A stretch of days one person has. `ask` is a single day the client owes us something: files, or only their word. */
export type Task = { id: string; who: string; title: string; startIso: string; endIso: string; kind: "work" | "ask"; give?: "files" | "word"; /** what it holds up */ why?: string; /** no day was agreed for it, so it isn't on the calendar */ undated?: boolean; /** the day one of us said it was done */ doneIso?: string };

/** How many days past its last day a piece of our work is, while nobody has said it is done; 0 when it isn't late. */
export const daysLate = (t: Task, todayIso: string) => (t.kind === "work" && !t.doneIso && t.endIso < todayIso ? daysBetween(t.endIso, todayIso) : 0);

/** The phase a piece of work falls in, by its place in `phases`: the first to end on or after its last day, else the last. */
export function phaseAt(t: Task, phases: readonly { endIso: string }[]): number {
  const i = phases.findIndex((p) => p.endIso >= t.endIso);
  return i < 0 ? phases.length - 1 : i;
}

export type Problem = { id: string; title: string; where: string; state: "open" | "fixed"; seen: number; whenIso: string; who?: string; note?: string; /** who told us, when it was a person */ from?: string; /** nobody can use the site because of it */ blocking?: boolean; /** we have answered, and it isn't mended yet */ answered?: boolean; /** the day they hear back by, while we haven't */ byIso?: string };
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
  /** whoever leads it first */
  team: string[];
  /** nobody leads it, so the first of `team` is only on it */
  unled?: boolean;
  stack: string[];
  shot?: { src: string; alt: string };
  liveIso: string | null;
  /** `liveIso` is what the client was told, so our own work running late doesn't move it: only an update or a change they accept does */
  agreed?: boolean;
  /** paused or closed: nobody is asked for anything but money */
  stopped?: boolean;
  /** it is closed and was live or handed over, so the client can still write to us and say what is broken */
  cared?: boolean;
  branches: Branch[];
  history: Commit[];
  tasks: Task[];
  site: SiteFacts | null;
  /** never sent to the client */
  resources?: Resource[];
  /** the phases as an update names them, once work has started */
  work?: { startedIso: string; phases: Pick<WorkPhase, "id" | "name" | "state" | "startIso" | "endIso">[] };
  /** the newest word on how it is going */
  update?: Update;
};

/** How we last said it was going, in our words. `movedTo` is the phase's new end, when that moved it. */
export type Update = { health: Health; phase: string; body: string; movedTo: string | null; who: string; iso: string };

/** Something the work needs to hand, the crew's alone: a document, a link, or a file. `sent` is when the client has the file too. */
export type Resource = { id: string; label: string; url?: string; piece?: Piece; /** one of our documents; the samples carry its words */ doc?: { id: number; body?: string; rev?: number }; sent?: boolean; who: string; whenIso: string };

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

export const problemGlyph = (p: Problem): GlyphState => (p.state === "fixed" ? "done" : p.from && !p.blocking ? "atrisk" : "failed");
