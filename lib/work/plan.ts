// The work on a signed project, as both sides see it: its phases, what the client owes us, and the updates. Pure. The
// phases and needs are the signed version's (lib/proposals/content.ts), with how far each has got (lib/work/load.ts).
// There are no prices in it, so any crew member may have it.
import { updateLimit, type Milestone, type Phase, type ProjectUpdate } from "@/lib/platform/client";
import { addDays, daysBetween, shortDate } from "@/lib/platform/format";
import type { PipelineRow } from "@/lib/platform/pipeline";

export const healths = ["ontrack", "atrisk", "late"] as const;
export type Health = (typeof healths)[number];
export const healthWord: Record<Health, string> = { ontrack: "On track", atrisk: "At risk", late: "Late" };

export const MAX_UPDATE = updateLimit;
/** A client's message, and what they say with something they sent. */
export const MAX_MESSAGE = 2000;
export const MAX_NEED_NOTE = 600;

/** Whether an email of ours went. Null when there is none. */
export type Mailed = "sending" | "sent" | "failed" | null;

export type WorkPhase = {
  id: string;
  name: string;
  /** what it delivers, by title */
  lines: string[];
  startIso: string | null;
  /** its end as it stands: the agreed one, unless an update moved it */
  endIso: string | null;
  agreedEndIso: string | null;
  state: "done" | "now" | "next";
  /** when we asked the client to approve it, until they answer */
  askedAtIso: string | null;
  /** the email that asked */
  mailed: Mailed;
  /** `crew` is who recorded it, when the client told us rather than pressing Approve */
  approved: { by: string; crew: string | null; dayIso: string } | null;
};

export type WorkNeed = {
  id: string;
  label: string;
  dateIso: string | null;
  /** open: they owe it. sent: they say it's sent, and we haven't checked. received: we have it. */
  state: "open" | "sent" | "received";
  /** where it is, in their words */
  note: string;
  dayIso: string | null;
};

export type WorkUpdate = {
  id: number;
  health: Health;
  phaseId: string | null;
  phase: string;
  body: string;
  /** the phase's new end, when it moved it */
  movedTo: string | null;
  author: string;
  initials: string;
  atIso: string;
  dayIso: string;
  mailed: Mailed;
};

export type Work = {
  title: string;
  /** the day work began; null while it is only signed */
  startedIso: string | null;
  /** in the proposal's order */
  phases: WorkPhase[];
  needs: WorkNeed[];
  /** newest first */
  updates: WorkUpdate[];
};

export const currentPhase = (w: Work): WorkPhase | undefined => w.phases.find((p) => p.state === "now");
/** The phase the client has been asked to approve. */
export const askedPhase = (w: Work): WorkPhase | undefined => w.phases.find((p) => p.state === "now" && p.askedAtIso !== null);
/** The one that starts when `phase` is approved. */
export const nextPhase = (w: Work): WorkPhase | undefined => w.phases.find((p) => p.state === "next");
export const allApproved = (w: Work): boolean => w.phases.length > 0 && w.phases.every((p) => p.state === "done");

/** "Phase 2 of 3, Build". */
export function phaseLine(w: Work): string | null {
  if (!w.startedIso) return null;
  const at = w.phases.findIndex((p) => p.state === "now");
  const phase = w.phases[at];
  return phase ? `Phase ${at + 1} of ${w.phases.length}, ${phase.name}` : "Every phase is approved";
}

/** The same with when it ends: "Phase 2 of 3, Build. Ends 29 Nov." */
export function statusLine(w: Work): string | null {
  const line = phaseLine(w);
  const end = currentPhase(w)?.endIso;
  return line && (end ? `${line}. Ends ${shortDate(end)}.` : `${line}.`);
}

/** A project's health is only worth showing for this long after someone last said how it is. */
export const STALE_DAYS = 14;

/**
 * How the project is, from the newest update: null before work starts, when every phase is approved, or when the phase it
 * was about has been approved since. "stale" once nobody has said anything for 14 days.
 */
export function healthOf(w: Work, todayIso: string): Health | "stale" | null {
  if (!w.startedIso || allApproved(w)) return null;
  const [latest] = w.updates;
  if (daysBetween(latest?.dayIso ?? w.startedIso, todayIso) >= STALE_DAYS) return "stale";
  if (!latest || w.phases.some((p) => p.id === latest.phaseId && p.state === "done")) return null;
  return latest.health;
}

/** What the Pipeline's row says about work that has started. */
export function workOnRow(w: Work | undefined, todayIso: string): Pick<PipelineRow, "health" | "flag" | "phase" | "phases" | "said"> {
  if (!w?.startedIso) return {};
  const health = healthOf(w, todayIso);
  const [latest] = w.updates;
  return {
    phases: w.phases.map((p) => ({ id: p.id, name: p.name, state: p.state, startIso: p.startIso, endIso: p.endIso, wasIso: p.agreedEndIso && p.agreedEndIso !== p.endIso ? p.agreedEndIso : undefined, approvedIso: p.approved?.dayIso, asked: p.state === "now" && p.askedAtIso !== null })),
    said: health ? { state: health, sinceIso: latest?.dayIso ?? w.startedIso, body: latest?.body, author: latest?.author } : undefined,
    phase: phaseLine(w) ?? undefined,
    health: health === "atrisk" || health === "late" ? health : undefined,
    flag: health === "stale" ? { tone: "attention", label: `No update in ${STALE_DAYS} days` } : undefined,
  };
}

/** The phase a need belongs under: the first that ends on or after its date, or else the last. */
function phaseOfNeed(w: Work, need: WorkNeed): WorkPhase | undefined {
  return w.phases.find((p) => need.dateIso !== null && p.endIso !== null && need.dateIso <= p.endIso) ?? w.phases.at(-1);
}

/** The timeline as PhaseRow draws it, with the needs as milestones. `them` is the client's first name, or null to say "you". */
export function timeline(w: Work, them: string | null): Phase[] {
  return w.phases.map((p): Phase => {
    const moved = p.endIso && p.agreedEndIso && p.endIso !== p.agreedEndIso ? `moved from ${shortDate(p.agreedEndIso)}` : null;
    const said =
      p.approved ? `Approved ${shortDate(p.approved.dayIso)}` : p.state === "now" ? (p.askedAtIso ? `Waiting for ${them ? `${them} to approve it` : "you to approve it"}` : "Now") : null;
    const note = [said, moved].filter((s) => s !== null).join(", ");
    return {
      name: p.name,
      startIso: p.startIso ?? "",
      endIso: p.endIso ?? "",
      state: p.state === "now" ? "active" : p.state,
      note: note ? note.charAt(0).toUpperCase() + note.slice(1) : undefined,
      milestones: w.needs
        .filter((n) => phaseOfNeed(w, n)?.id === p.id)
        .sort((a, b) => (a.dateIso ?? "").localeCompare(b.dateIso ?? ""))
        .map((n): Milestone => ({ label: n.state === "sent" ? `${n.label}, sent` : n.label, dateIso: n.dateIso, who: n.state === "open" ? "yours" : "done" })),
    };
  });
}

/** How far ahead something they owe us counts as waiting on them; the timeline has the rest. */
const NEED_AHEAD_DAYS = 14;
/** What they owe us now: overdue, due soon, or with no date. The soonest first. */
export const needsNow = (w: Work, todayIso: string): WorkNeed[] =>
  w.needs
    .filter((n) => n.state === "open" && (n.dateIso === null || n.dateIso <= addDays(todayIso, NEED_AHEAD_DAYS)))
    .sort((a, b) => (a.dateIso ?? "").localeCompare(b.dateIso ?? ""));

/** "Due 5 Dec", or how late it is. */
export function needDue(n: WorkNeed, todayIso: string): string {
  if (!n.dateIso) return "No date yet";
  const late = daysBetween(n.dateIso, todayIso);
  return late > 0 ? `Was due ${shortDate(n.dateIso)}` : late === 0 ? "Due today" : `Due ${shortDate(n.dateIso)}`;
}

/** The first link in what someone wrote, if it is a real web address. */
export function linkIn(note: string): string | null {
  const [found] = note.match(/https?:\/\/[^\s<>"]+/i) ?? [];
  if (!found) return null;
  try {
    return new URL(found.replace(/[.,;:!?)\]]+$/, "")).href;
  } catch {
    return null;
  }
}

export const asUpdate = (u: WorkUpdate): ProjectUpdate => ({ health: u.health, phase: u.phase, body: u.body, initials: u.initials, author: u.author, whenIso: u.dayIso });

const how: Record<Health, string> = { ontrack: "is on track", atrisk: "is at risk", late: "is late" };
/** "Build is at risk, now ends 5 Dec": an update in a line, as its email's subject and in /c. */
export const updateTitle = (u: Pick<WorkUpdate, "phase" | "health" | "movedTo">): string => `${u.phase} ${how[u.health]}${u.movedTo ? `, now ends ${shortDate(u.movedTo)}` : ""}`;

/** What a client's message says it is about when they were asked to approve a phase and something isn't right. */
export const notRight = (phase: string): string => `${phase}, not approved`;
/** Why an update can't be posted as it is, or null. The composer and the server both ask. */
export function updateProblem(w: Pick<Work, "startedIso"> & { phases: readonly Pick<WorkPhase, "id" | "name" | "state" | "startIso" | "endIso">[] }, u: { phaseId: string; health: Health; body: string; movedTo: string | null }, todayIso: string): string | null {
  const phase = w.phases.find((p) => p.id === u.phaseId);
  if (!w.startedIso) return "Work hasn't started.";
  if (!phase) return "Pick a phase.";
  if (!u.body.trim()) return "Write what changed.";
  if (u.body.trim().length > MAX_UPDATE) return `Keep it to ${MAX_UPDATE} characters.`;
  if (u.health === "ontrack") return u.movedTo ? "Only At risk and Late move the date." : null;
  if (phase.state === "done") return `${phase.name} is approved, so its date can't move.`;
  if (!u.movedTo) return `Give ${phase.name} a new end date.`;
  if (u.movedTo < todayIso) return "The new end date has passed.";
  if (phase.startIso && u.movedTo < phase.startIso) return `${phase.name} would end before it starts.`;
  return null;
}
