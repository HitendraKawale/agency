// Which screen the client's proposal opens on, and the day it can be accepted until (the Doop page "Next moment",
// N4 to N8). Worked out from the record each time, never stored. The server checks acceptance with the same
// `validUntil`, so the page and the refusal can't disagree.
import { addDays, daysBetween, istDate } from "@/lib/platform/format";

/** A message since the version was sent, oldest first: the client's, or a reply from the crew. */
export type Turn = { from: "client" | "crew"; dayIso: string };

/** The turns in `said` (oldest first) since the version that went out at `sentAt`. */
export const turnsSince = (said: readonly { from: Turn["from"]; atIso: string }[], sentAt: Date): Turn[] =>
  said.filter((m) => m.atIso > sentAt.toISOString()).map((m) => ({ from: m.from, dayIso: istDate(new Date(m.atIso)) }));

export type Moment =
  | "accepted" // signed: what happens next
  | "stopped" // the project is paused or closed: read only
  | "ended" // past its date: Accept is gone
  | "waiting" // they asked, and we owe an answer
  | "answered" // we answered since
  | "changed" // a newer version than the first
  | "read"; // the whole read

/**
 * The last day it can be accepted: the version's date, plus every day the client spent waiting on us. A wait runs
 * from their first unanswered message to our reply, or to today while it is still open. Asking after it has ended
 * doesn't bring it back.
 */
export function validUntil(untilIso: string, turns: readonly Turn[], todayIso: string): string {
  let until = untilIso;
  let askedIso: string | null = null;
  const answered = (byIso: string) => {
    if (askedIso !== null && askedIso <= until) until = addDays(until, Math.max(0, daysBetween(askedIso, byIso)));
    askedIso = null;
  };
  for (const t of turns) {
    if (t.from === "client") askedIso ??= t.dayIso;
    else answered(t.dayIso);
  }
  answered(todayIso);
  return until;
}

export function momentOf(p: { accepted: boolean; stopped: boolean; version: number; untilIso: string; turns: readonly Turn[]; todayIso: string }): Moment {
  if (p.accepted) return "accepted";
  if (p.stopped) return "stopped";
  if (p.todayIso > validUntil(p.untilIso, p.turns, p.todayIso)) return p.turns.at(-1)?.from === "client" ? "waiting" : "ended";
  const last = p.turns.at(-1);
  if (last) return last.from === "client" ? "waiting" : "answered";
  return p.version > 1 ? "changed" : "read";
}

/** Whether the version can be signed today. Asking a question or for changes doesn't take that away. */
export const canAccept = (p: Parameters<typeof momentOf>[0]): boolean => !p.accepted && !p.stopped && p.todayIso <= validUntil(p.untilIso, p.turns, p.todayIso);
