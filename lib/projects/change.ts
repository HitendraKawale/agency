// What the crew can change on a project from /admin, and what each change means. Pure, so the server's
// transaction (lib/projects/edit.ts) and the Pipeline's instant update (useOptimistic) apply the same rule.
// The step stays computed (lib/db/pipeline.ts): pause, close and reopen set the dates it is computed from.
// Share opens the project to its client in /c (and lets their contact address sign in); unshare closes it again.
import { Schema } from "effect";
import { firstName } from "@/lib/platform/format";
import { isOpen, type PipelineRow, type Step } from "@/lib/platform/pipeline";

export const ProjectChange = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("owner"), ownerId: Schema.NullOr(Schema.String) }),
  Schema.Struct({ kind: Schema.Literal("ball"), ball: Schema.Literals(["us", "client"]) }),
  Schema.Struct({ kind: Schema.Literal("pause") }),
  Schema.Struct({ kind: Schema.Literal("close") }),
  Schema.Struct({ kind: Schema.Literal("reopen") }),
  Schema.Struct({ kind: Schema.Literal("share") }),
  Schema.Struct({ kind: Schema.Literal("unshare") }),
]);
export type ProjectChange = typeof ProjectChange.Type;

/** The fields a change touches, as stored. */
export type ProjectState = { ownerId: string | null; ball: "us" | "client"; pausedAt: Date | null; closedAt: Date | null; sharedAt: Date | null };

/** The stored fields after `change`, or null when it changes nothing (already paused, same owner). */
export function nextState(before: ProjectState, change: ProjectChange, now: Date): ProjectState | null {
  switch (change.kind) {
    case "owner":
      return change.ownerId === before.ownerId ? null : { ...before, ownerId: change.ownerId };
    case "ball":
      return change.ball === before.ball ? null : { ...before, ball: change.ball };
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
  }
}

/** Which of pause, close and reopen make sense at a step. */
export const stepActions = (step: Step): ("pause" | "close" | "reopen")[] =>
  step === "closed" ? ["reopen"] : step === "paused" ? ["reopen", "close"] : ["pause", "close"];

/** The activity line, in the Pipeline's voice: "Hitendra gave it to Mayank". */
export function activityText(change: ProjectChange, by: { id: string; name: string }, names: { owner?: string; contact: string }): string {
  switch (change.kind) {
    case "owner":
      if (change.ownerId === null) return `${by.name} unassigned it`;
      return change.ownerId === by.id ? `${by.name} took it` : `${by.name} gave it to ${names.owner ?? "someone"}`;
    case "ball":
      return change.ball === "client" ? `${by.name} marked it waiting on ${firstName(names.contact)}` : `${by.name} marked it as needing us`;
    case "pause":
      return `${by.name} paused it`;
    case "close":
      return `${by.name} closed it`;
    case "reopen":
      return `${by.name} reopened it`;
    case "share":
      return `${by.name} shared it with ${firstName(names.contact)}`;
    case "unshare":
      return `${by.name} stopped sharing it with ${firstName(names.contact)}`;
  }
}

/** The row as it will look once the server has the change: what the Pipeline shows straight away. */
export function applyToRow(row: PipelineRow, change: ProjectChange, todayIso: string): PipelineRow {
  switch (change.kind) {
    case "owner":
      return { ...row, ownerId: change.ownerId };
    case "ball":
      return { ...row, ball: change.ball };
    case "pause":
      return isOpen(row.step) ? { ...row, step: "paused", reached: row.step } : row;
    case "close":
      return { ...row, step: "closed", reached: isOpen(row.step) ? row.step : row.reached };
    case "reopen":
      return isOpen(row.step) ? row : { ...row, step: row.reached ?? "request" };
    case "share":
      return row.sharedIso ? row : { ...row, sharedIso: todayIso };
    case "unshare":
      return { ...row, sharedIso: null };
  }
}
