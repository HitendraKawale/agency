// The clock on a project whose client has the next move: what happens on which day, and which step is next. Pure, so the
// tick that takes a step (./steps.ts), the email that names its date (lib/jobs/chase.ts) and the Pipeline agree.
//
// Days are counted on the India calendar from the day the move became theirs. Each step needs the email of the one before it
// to have gone, and keeps a distance from it, so an outage or a failed email makes the rest later and never bunches them.
import { addDays, daysBetween, istDate, shortDate } from "@/lib/platform/format";
import { morningOf } from "@/lib/jobs/hours";
import type { PipelineRow } from "@/lib/platform/pipeline";

/** `gap` is the fewest days after the email before it went out. */
export const steps = [
  { day: 23, kind: "warn", gap: 0 },
  { day: 30, kind: "pause", gap: 7 },
  { day: 76, kind: "closing", gap: 14 },
  { day: 89, kind: "last", gap: 13 },
  { day: 90, kind: "close", gap: 1 },
] as const;
export type Step = (typeof steps)[number];
export type StepKind = Step["kind"];

/** How many days before a step the crew sees it coming. */
export const NOTICE_DAYS = 3;

/** One step of one wait: a wait that starts again on another day has steps of its own. */
export const chaseKey = (projectId: string, startIso: string, day: number) => `chase:${projectId}:${startIso}:${day}`;

/** The day the count of the step called `key` started. */
const startOf = (key: string) => key.split(":").at(-2) ?? "";

export type Sent = { key: string; doneAt: Date | null; deadAt: Date | null };

export type Next = {
  kind: StepKind;
  day: number;
  /** ahead: it hasn't been taken. sending, failed: it has, and its email hasn't gone, so nothing follows yet */
  state: "ahead" | "sending" | "failed";
  /** the day it happens */
  onIso: string;
  /** the day the count started */
  startIso: string;
  key: string;
};

type Wait = {
  projectId: string;
  since: Date;
  /** when we paused it for silence, and the key of the email that said so */
  silence: { at: Date; key: string } | null;
  sent: readonly Sent[];
  /** each time someone held its clock and let it go again */
  holds: readonly { from: Date; to: Date }[];
};

/** How long this wait was held after `at`. Letting it go moved `since` on by the hold, so the holds are taken back from the last. */
function heldAfter({ since, holds }: Pick<Wait, "since" | "holds">, at: Date): number {
  let start = since.getTime();
  for (const { from, to } of holds.toSorted((a, b) => b.to.getTime() - a.to.getTime())) {
    // before `at`, or before this wait began
    if (to <= at || to.getTime() < start) break;
    start -= to.getTime() - Math.max(from.getTime(), at.getTime());
  }
  return since.getTime() - start;
}

const later = (iso: string, ms: number) => addDays(iso, Math.round(ms / 86_400_000));

/**
 * The next step of a wait, given that chasing was switched on at `onAt`; null once it has closed. A step that was due before
 * then is never taken: the count starts again from that day instead (from day 30 for a project that was already paused).
 */
export function nextStep(w: Wait, onAt: Date): Next | null {
  return walk(w, countedFrom(w, onAt));
}

/** The day the count starts. It is judged as it stood when chasing was switched on, so it can't change as steps are taken, and only a hold moves it. */
function countedFrom(w: Wait, onAt: Date): string {
  const { since, silence } = w;
  // one we paused goes on from what the pause was counted from, unless the client was handed something new since
  const paused = silence && since.getTime() - heldAfter(w, silence.at) <= silence.at.getTime() ? { at: silence.at, startIso: startOf(silence.key) } : null;
  const now = paused ? later(paused.startIso, heldAfter(w, paused.at)) : istDate(since);
  if (paused && paused.at >= onAt) return now;

  const heldSince = heldAfter(w, onAt);
  const then = paused ? later(paused.startIso, heldAfter(w, paused.at) - heldSince) : istDate(new Date(since.getTime() - heldSince));
  const next = walk(w, then);
  if (next === null || next.state !== "ahead" || morningOf(next.onIso) >= onAt) return now;
  const onDay = istDate(onAt);
  return later(silence && silence.at < onAt ? addDays(onDay, -30) : onDay, heldSince);
}

function walk({ projectId, silence, sent }: Wait, startIso: string): Next | null {
  let before: string | null = null;
  for (const { day, kind, gap } of steps) {
    if (silence && day < 30) continue;
    const key = silence && kind === "pause" ? silence.key : chaseKey(projectId, startIso, day);
    const job = sent.find((s) => s.key === key);
    if (job?.doneAt) {
      before = istDate(job.doneAt);
      continue;
    }
    const at = { kind, day, startIso, key };
    const natural = addDays(startIso, day);
    const spaced = before === null ? natural : addDays(before, gap);
    const onIso = spaced > natural ? spaced : natural;
    // a pause whose email isn't in the outbox any more can't be followed by anything
    if (job || (silence && kind === "pause")) return { ...at, onIso, state: job && !job.deadAt ? "sending" : "failed" };
    return { ...at, onIso, state: "ahead" };
  }
  return null;
}

/** The day an email sent on `todayIso` can promise for the step after it: never sooner than the step itself will come. */
export function dayAfter(startIso: string, kind: "pause" | "close", from: "warn" | "closing" | "last", todayIso: string): string {
  const natural = addDays(startIso, kind === "pause" ? 30 : 90);
  // the last warning has to go between this email and the close
  const spaced = addDays(todayIso, from === "warn" ? 7 : from === "closing" ? 14 : 1);
  return spaced > natural ? spaced : natural;
}

/** What a project's row carries about the wait. */
export type Quiet = {
  /** whole days the client has had it; it stops while someone holds it */
  days: number;
  held: boolean;
  /** someone nudged them today, which is all a day allows */
  nudged: boolean;
  /** null while nothing will happen by itself */
  next: Next | null;
};

const inDays = (days: number) => (days <= 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`);
const what: Record<StepKind, string> = { warn: "Warning", pause: "Pauses", closing: "Close warning", last: "Last warning", close: "Closes" };

/** Whether the crew should see it now: it is close, or stuck. */
export const isNear = (next: Next | null, todayIso: string): next is Next => next !== null && (next.state === "failed" || (next.state === "ahead" && daysBetween(todayIso, next.onIso) <= NOTICE_DAYS));

/** The chip on the Pipeline's row and card. */
export function quietFlag(q: Quiet | undefined, todayIso: string): PipelineRow["flag"] {
  const next = q?.next ?? null;
  if (!isNear(next, todayIso)) return undefined;
  if (next.state === "failed") return { tone: "bad", label: "Warning didn't send" };
  return { tone: "attention", label: `${what[next.kind]} ${inDays(daysBetween(todayIso, next.onIso))}` };
}

/** What will happen and when, to the crew: "We pause it on 10 Dec unless Priya answers." */
export function comingLine(next: Next, them: string, todayIso: string): string {
  const on = next.onIso <= todayIso ? "today" : `on ${shortDate(next.onIso)}`;
  switch (next.kind) {
    case "warn":
      return `We email ${them} ${on} that it will pause.`;
    case "pause":
      return `It pauses ${on} unless ${them} answers.`;
    case "closing":
    case "last":
      return `We email ${them} ${on} that it will close.`;
    case "close":
      return `It closes ${on} unless ${them} answers.`;
  }
}
