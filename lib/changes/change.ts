// A change: something a client wants that the proposal they signed doesn't cover, with a price of its own. Only the crew
// opens one, always against the line that doesn't cover it, and work on it starts once the client accepts. Pure: the form,
// both sides' pages, the email and the server work out what it says from here.
import type { GlyphState } from "@/components/platform/status-glyph";
import type { Ability } from "@/lib/crew/access";
import { addDays, shortDate } from "@/lib/platform/format";
import type { LifecycleEntry } from "@/lib/platform/lifecycle";
import type { Content, Plan } from "@/lib/proposals/content";
import { currentPhase, type Mailed, type Work } from "@/lib/work/plan";

/** draft: only the crew has it. sent: the client has the price and hasn't answered. */
export type ChangeState = "draft" | "sent" | "accepted" | "done" | "declined" | "withdrawn";

export type Change = {
  id: number;
  /** the client's message it came from */
  messageId: number | null;
  title: string;
  body: string;
  /** "Version 3, Booking flow: English only" */
  basis: string;
  /** null for a crew member who may not see prices */
  pricePaise: number | null;
  days: number;
  rev: number;
  state: ChangeState;
  /** who sent the price, or who wrote the draft */
  by: { name: string; initials: string };
  /** when the price went to the client */
  sentAtIso: string | null;
  sentIso: string | null;
  answered: { by: string; atIso: string; dayIso: string } | null;
  /** we built it and asked them to try it; null again once they send it back */
  ready: { atIso: string; crewId: string | null; mailed: Mailed } | null;
  doneIso: string | null;
  doneAtIso: string | null;
  /** who of theirs said it is right; null when we marked it done ourselves */
  doneBy: string | null;
  mailed: Mailed;
};

export const MAX_TITLE = 80;
export const MAX_BODY = 2000;
export const MAX_DAYS = 365;
/** ₹10 crore, as the proposal's own limit is */
export const MAX_PRICE = 1_000_000_000_00;

export type ChangeFields = {
  title: string;
  body: string;
  /** the signed line that doesn't cover it */
  lineId: string;
  pricePaise: number;
  days: number;
};

/** What a crew member can do to one that exists. */
export const changeActs = ["withdraw", "done", "undone", "resend"] as const;
export type ChangeAct = (typeof changeActs)[number];
/** The same as a button on a card; `open` is the form, for a draft. */
export type ChangePress = { kind: ChangeAct | "open"; id: number };
/** What each takes: all of them. Anything that shows the client a price, or takes one back, is for whoever may do both. */
export const changeTakes: Record<ChangePress["kind"], readonly Ability[]> = { open: ["money"], withdraw: ["money", "clients"], resend: ["money", "clients"], done: ["projects"], undone: ["projects"] };

/** A line of the signed proposal: what a change isn't covered by, or a fix is. */
export type SignedLine = { id: string; label: string; basis: string };

const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

export function signedLines(version: number, content: Content): SignedLine[] {
  return content.phases
    .flatMap((p) => p.lines)
    .filter((l) => l.title.trim())
    .map((l) => {
      const title = l.title.trim();
      const note = l.note.trim().replace(/\s+/g, " ").replace(/\.$/, "");
      return { id: l.id, label: title, basis: `Version ${version}, ${title}${note ? `: ${cut(note, 160)}` : ""}` };
    });
}

/** What F answers a client's message with. */
export const fixReply = (line: SignedLine) => `Fix, no charge, covered by ${line.label}.`;

/** Why a change can't be kept or sent as it is, or null. The form and the server both ask. */
export function changeProblem(f: Omit<ChangeFields, "lineId" | "pricePaise"> & { lineId: string | null; pricePaise: number | null }, send: boolean): string | null {
  if (!f.title.trim()) return "Give it a title.";
  if (f.title.trim().length > MAX_TITLE) return `Keep the title to ${MAX_TITLE} characters.`;
  if (f.body.trim().length > MAX_BODY) return `Keep it to ${MAX_BODY} characters.`;
  if (!f.lineId) return "Pick the line that doesn't cover it.";
  if (!f.pricePaise || f.pricePaise > MAX_PRICE) return "Give it a price. A fix is free, so it isn't a change.";
  if (!Number.isInteger(f.days) || f.days < 0 || f.days > MAX_DAYS) return `Days go from 0 to ${MAX_DAYS}.`;
  if (send && !f.body.trim()) return "Write what they get.";
  return null;
}

/** Which end `days` move, and where to: the phase that is on, or the last one. Null when nothing moves. */
export function endMove(work: Work, days: number): { phaseId: string; phase: string; fromIso: string; toIso: string } | null {
  const phase = currentPhase(work) ?? work.phases.at(-1);
  if (!phase?.endIso || days === 0) return null;
  return { phaseId: phase.id, phase: phase.name, fromIso: phase.endIso, toIso: addDays(phase.endIso, days) };
}

/** "Build would end on 3 Dec, not 29 Nov." */
export const moveLine = (m: { phase: string; fromIso: string; toIso: string }) => `${m.phase} would end on ${shortDate(m.toIso)}, not ${shortDate(m.fromIso)}.`;

const numbers = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
/** "four days" */
export const inDays = (n: number) => `${numbers[n] ?? n} ${n === 1 ? "day" : "days"}`;
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What the project comes to without this change and with it, counting the ones accepted before. Null by the month, which has no total. */
export function priceMove(signed: { plan: Plan; pricePaise: number }, changes: readonly Change[], c: Change): { fromPaise: number; toPaise: number } | null {
  if (signed.plan === "monthly" || c.pricePaise === null) return null;
  const others = changes.filter((x) => x.id !== c.id && isAccepted(x));
  const fromPaise = others.reduce((sum, x) => sum + (x.pricePaise ?? 0), signed.pricePaise);
  return { fromPaise, toPaise: fromPaise + c.pricePaise };
}

export const isAccepted = (c: Pick<Change, "state">) => c.state === "accepted" || c.state === "done";
export const isWaiting = (c: Pick<Change, "state">) => c.state === "sent";

export const changeGlyph: Record<ChangeState, GlyphState> = { draft: "draft", sent: "waiting", accepted: "accepted", done: "done", declined: "closed", withdrawn: "closed" };

/** Where it stands, in a line. `them` is the client's first name, or null to say "you". */
export function changeLine(c: Change, them: string | null): string {
  switch (c.state) {
    case "draft":
      return "Draft, not sent";
    case "sent":
      return them ? `Waiting for ${them} since ${shortDate(c.sentIso ?? "")}` : "Waiting for your answer";
    case "accepted":
      if (c.ready) return them ? `Waiting for ${them} to try it` : "Waiting for you to try it";
      return `Accepted ${shortDate(c.answered?.dayIso ?? "")}`;
    case "done":
      return `Done ${shortDate(c.doneIso ?? "")}`;
    case "declined":
      return `${them ? `${them} said not now` : "You said not now"}, ${shortDate(c.answered?.dayIso ?? "")}`;
    case "withdrawn":
      return them ? "Withdrawn" : "We took it back";
  }
}

/** The ten steps with what the changes say on step 7. A project paused there keeps the pause's own words. */
export function withChanges(entries: LifecycleEntry[], changes: readonly Change[], them: string | null): LifecycleEntry[] {
  const waiting = changes.filter(isWaiting);
  const accepted = changes.filter(isAccepted);
  const open = accepted.filter((c) => c.state === "accepted");
  const [first] = waiting.length ? waiting : open.length ? open : accepted;
  if (!first) return entries;
  const n = waiting.length || open.length || accepted.length;
  const what = n === 1 ? first.title : `${n} changes`;
  const fact = waiting.length
    ? `${what} ${n === 1 ? "is" : "are"} priced and ${n === 1 ? "waits" : "wait"} for ${them ? `${them}'s` : "your"} answer`
    : open.length
      ? `${them ?? "You"} accepted ${what}, and it's being worked on`
      : `${what} ${n === 1 ? "is" : "are"} done`;
  const dateIso = (waiting.length ? first.sentIso : (first.doneIso ?? first.answered?.dayIso)) ?? undefined;
  return entries.map((e): LifecycleEntry => (e.id !== "changes" || e.state === "now" ? e : { ...e, state: "ongoing", glyph: waiting.length ? "waiting" : open.length ? "active" : "done", fact, dateIso }));
}

/** What its invoice is about, copied there so it stands on its own. */
export const billedNote = (c: { basis: string; answeredBy: string; answeredIso: string }, number: string) =>
  `A change to proposal ${number}, accepted by ${c.answeredBy} on ${shortDate(c.answeredIso)} ${c.answeredIso.slice(0, 4)}.\nNot covered by ${c.basis.charAt(0).toLowerCase()}${c.basis.slice(1)}.`;

