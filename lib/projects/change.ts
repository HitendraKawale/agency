// What the crew can change on a project from /admin, and what each change means. Pure, so the server's
// transaction (lib/projects/edit.ts) and the Pipeline's instant update (useOptimistic) apply the same rule.
// The step stays computed (lib/db/pipeline.ts): pause, close and reopen set the dates it is computed from.
// Share opens the project to its client in /c (and lets their contact address sign in); unshare closes it again.
// Delete takes a closed project out of every list and away from its client; restore puts it back, closed.
// Hold stops the clock that pauses and closes a quiet project (lib/chase); release lets it go on from where it was.
import { Schema } from "effect";
import { firstName } from "@/lib/platform/format";
import { isOpen, urgencies, urgencyLabel, type PipelineRow, type Step, type Urgency } from "@/lib/platform/pipeline";

export const ProjectChange = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("owner"), ownerId: Schema.NullOr(Schema.String) }),
  Schema.Struct({ kind: Schema.Literal("ball"), ball: Schema.Literals(["us", "client"]) }),
  Schema.Struct({ kind: Schema.Literal("urgency"), urgency: Schema.Literals(urgencies) }),
  Schema.Struct({ kind: Schema.Literal("pause") }),
  Schema.Struct({ kind: Schema.Literal("close") }),
  Schema.Struct({ kind: Schema.Literal("reopen") }),
  Schema.Struct({ kind: Schema.Literal("share") }),
  Schema.Struct({ kind: Schema.Literal("unshare") }),
  Schema.Struct({ kind: Schema.Literal("hold") }),
  Schema.Struct({ kind: Schema.Literal("release") }),
  Schema.Struct({ kind: Schema.Literal("delete") }),
  Schema.Struct({ kind: Schema.Literal("restore") }),
]);
export type ProjectChange = typeof ProjectChange.Type;

/** The fields a change touches, as stored. */
export type ProjectState = { ownerId: string | null; ball: "us" | "client"; pausedAt: Date | null; closedAt: Date | null; sharedAt: Date | null; heldAt: Date | null; deletedAt: Date | null; urgency: Urgency };

/** The stored fields after `change`, or null when it changes nothing (already paused, same owner). */
export function nextState(before: ProjectState, change: ProjectChange, now: Date): ProjectState | null {
  switch (change.kind) {
    case "owner":
      return change.ownerId === before.ownerId ? null : { ...before, ownerId: change.ownerId };
    case "ball":
      return change.ball === before.ball ? null : { ...before, ball: change.ball };
    case "urgency":
      return change.urgency === before.urgency ? null : { ...before, urgency: change.urgency };
    case "pause":
      return before.pausedAt || before.closedAt ? null : { ...before, pausedAt: now };
    case "close":
      return before.closedAt ? null : { ...before, closedAt: now };
    case "reopen":
      return before.pausedAt || before.closedAt ? { ...before, pausedAt: null, closedAt: null } : null;
    case "share":
      return before.sharedAt ? null : { ...before, sharedAt: now };
    case "unshare":
      return before.sharedAt ? { ...before, sharedAt: null } : null;
    case "hold":
      return before.heldAt ? null : { ...before, heldAt: now };
    case "release":
      return before.heldAt ? { ...before, heldAt: null } : null;
    case "delete":
      return before.deletedAt ? null : { ...before, deletedAt: now, sharedAt: null };
    case "restore":
      return before.deletedAt ? { ...before, deletedAt: null } : null;
  }
}

export const RESTORE_FIRST = "It's deleted. Restore it first.";
export const CLOSE_FIRST = "Close it before you delete it.";
/** Why a project can't take `change` at all, or null. A deleted one only comes back; only a closed one can be deleted. */
export function changeRefused(before: Pick<ProjectState, "closedAt" | "deletedAt">, change: ProjectChange): string | null {
  if (before.deletedAt && change.kind !== "restore" && change.kind !== "delete") return RESTORE_FIRST;
  if (change.kind === "delete" && !before.closedAt) return CLOSE_FIRST;
  return null;
}

/** Which of pause, close and reopen make sense at a step. */
export const stepActions = (step: Step): ("pause" | "close" | "reopen")[] =>
  step === "closed" ? ["reopen"] : step === "paused" ? ["reopen", "close"] : ["pause", "close"];

/** The activity line, in the Pipeline's voice: "Hitendra gave it to Mayank". */
export function activityText(change: ProjectChange, by: { id: string; name: string }, names: { owner?: string; contact: string; /** closing it after its handover */ done?: boolean }): string {
  switch (change.kind) {
    case "owner":
      if (change.ownerId === null) return `${by.name} unassigned it`;
      return change.ownerId === by.id ? `${by.name} took it` : `${by.name} gave it to ${names.owner ?? "someone"}`;
    case "ball":
      return change.ball === "client" ? `${by.name} marked it waiting on ${firstName(names.contact)}` : `${by.name} marked it as needing us`;
    case "urgency":
      return `${by.name} set its urgency to ${urgencyLabel[change.urgency].toLowerCase()}`;
    case "pause":
      return `${by.name} paused it`;
    case "close":
      return names.done ? `${by.name} closed it, all done` : `${by.name} closed it`;
    case "reopen":
      return `${by.name} reopened it`;
    case "share":
      return `${by.name} shared it with ${firstName(names.contact)}`;
    case "unshare":
      return `${by.name} stopped sharing it with ${firstName(names.contact)}`;
    case "hold":
      return `${by.name} stopped its 90-day clock`;
    case "release":
      return `${by.name} started its 90-day clock again`;
    case "delete":
      return `${by.name} deleted it`;
    case "restore":
      return `${by.name} restored it`;
  }
}

/** Since when the client has had the next move, after `change`. Held days don't count, so taking it off hold moves the start on by them. */
export function waitingAfter(p: { ball: "us" | "client"; waitingSince: Date | null; heldAt: Date | null }, after: ProjectState, change: ProjectChange, now: Date): Date | null {
  if (after.ball === "us") return null;
  // the clock starts when the move becomes theirs, and again when the project is reopened
  if (after.ball !== p.ball || change.kind === "reopen" || !p.waitingSince) return now;
  if (change.kind !== "release" || !p.heldAt) return p.waitingSince;
  return new Date(now.getTime() - Math.max(0, p.heldAt.getTime() - p.waitingSince.getTime()));
}

/** Without what the clock was about to do, which this change stops or puts off; the server says what is next. */
const settled = (row: PipelineRow): PipelineRow => (row.wait ? { ...row, wait: undefined, flag: undefined } : row);

/** The row as it will look once the server has the change: what the Pipeline shows straight away. */
export function applyToRow(row: PipelineRow, change: ProjectChange, todayIso: string): PipelineRow {
  switch (change.kind) {
    case "owner":
      return { ...row, ownerId: change.ownerId };
    case "ball":
      return { ...settled(row), ball: change.ball };
    case "urgency":
      return { ...row, urgency: change.urgency };
    case "pause":
      return isOpen(row.step) ? { ...settled(row), step: "paused", reached: row.step } : row;
    case "close":
      return { ...settled(row), step: "closed", reached: isOpen(row.step) ? row.step : row.reached };
    case "reopen":
      return isOpen(row.step) ? row : { ...settled(row), step: row.reached ?? "request" };
    case "share":
      return row.sharedIso ? row : { ...row, sharedIso: todayIso };
    case "unshare":
      return { ...row, sharedIso: null };
    case "hold":
      return { ...row, held: true, ...(row.wait && { flag: undefined, wait: { ...row.wait, held: true, next: null } }) };
    case "release":
      return { ...row, held: false, ...(row.wait && { wait: { ...row.wait, held: false } }) };
    case "delete":
      return row.step === "closed" ? { ...row, deletedIso: todayIso, sharedIso: null } : row;
    case "restore":
      return { ...row, deletedIso: undefined };
  }
}
