// The crew's changes to a project's monthly costs, and the day it went live. The client sees a line in /c 10 seconds after it is
// saved, so whoever saved it can take it back until then.
import { and, desc, eq, isNull } from "drizzle-orm";
import { Effect } from "effect";
import { activity, audit, costLine, project } from "@/lib/db/schema";
import { UNDO_MS } from "@/lib/jobs/outbox";
import { formatRupees, shortDate } from "@/lib/platform/format";
import { lastChange, type Editor } from "@/lib/projects/edit";
import { lockProject, refused, transact, type Outcome } from "@/lib/projects/transact";
import type { Tx } from "@/lib/requests/save";
import { costProblem, type CostFields } from "./costs";

type Mine = { projectId: string; by: Editor; now?: Date };

/** What a save did: Undo takes `added` off and puts `ended` back. */
export type CostChange = { added: number | null; ended: number | null };

const log = async (tx: Tx, e: { projectId: string; by: Editor; text: string; action: string; before?: Record<string, unknown>; after: Record<string, unknown>; at: Date }) => {
  await tx.insert(activity).values({ projectId: e.projectId, initials: e.by.initials, text: e.text, at: e.at });
  await tx.insert(audit).values({ crewId: e.by.id, projectId: e.projectId, action: e.action, before: e.before ?? {}, after: e.after, at: e.at });
};

/**
 * Add a line (`fields`), change one (`of` and `fields`: the old one ends and a new one takes its place), or end one (`of` alone).
 * A line someone else has changed or ended meanwhile is refused.
 */
export const saveCost = Effect.fn("saveCost")(function* (input: Mine & { of: number | null; fields: CostFields | null }) {
  const { projectId, of, fields, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<CostChange>> => {
    const why = fields && costProblem(fields);
    if (why) return refused(why);
    if (!fields && of === null) return refused("nothing to save");
    const p = await lockProject(tx, projectId);
    if (!p) return refused(`no project ${projectId}`);
    const [was] = of === null ? [] : await tx.update(costLine).set({ endedAt: now }).where(and(eq(costLine.id, of), eq(costLine.projectId, projectId), isNull(costLine.endedAt))).returning();
    if (of !== null && !was) return { kind: "stale", ...(await lastChange(tx, projectId, now)) };
    const [made] = fields
      ? await tx.insert(costLine).values({ projectId, label: fields.label.trim(), note: fields.note.trim(), monthlyPaise: fields.monthlyPaise, createdBy: by.id, createdAt: now }).returning()
      : [];
    const done: CostChange = { added: made?.id ?? null, ended: was?.id ?? null };
    const price = made && `${formatRupees(made.monthlyPaise)} a month`;
    const text = !made ? `${by.name} ended the monthly cost of ${was?.label}` : was ? `${by.name} changed the monthly cost of ${was.label}, ${price}` : `${by.name} added a monthly cost, ${made.label}, ${price}`;
    const kept = (l: typeof was) => (l ? { label: l.label, note: l.note, monthlyPaise: l.monthlyPaise } : {});
    await log(tx, { projectId, by, text, action: "monthly cost", before: kept(was), after: { ...kept(made), ...done }, at: now });
    return { kind: "done", ...done };
  });
});

/** Take back `by`'s own save before the client can see it. */
export const undoCost = Effect.fn("undoCost")(function* (input: Mine & CostChange) {
  const { projectId, added, ended, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const p = await lockProject(tx, projectId);
    if (!p) return refused(`no project ${projectId}`);
    const rows = await tx.select({ at: audit.at, after: audit.after }).from(audit).where(and(eq(audit.projectId, projectId), eq(audit.crewId, by.id), eq(audit.action, "monthly cost"))).orderBy(desc(audit.id)).limit(20);
    const mine = rows.find((r) => r.after.added === added && r.after.ended === ended);
    if (!mine) return refused(`that isn't ${by.id}'s to take back`);
    if (now.getTime() - mine.at.getTime() >= UNDO_MS) return refused("they can see it now");
    if (added !== null) {
      const gone = await tx.delete(costLine).where(and(eq(costLine.id, added), isNull(costLine.endedAt))).returning({ id: costLine.id });
      if (gone.length === 0) return refused(`${added} has been changed since`);
    }
    // only while it is as this save left it
    if (ended !== null) await tx.update(costLine).set({ endedAt: null }).where(and(eq(costLine.id, ended), eq(costLine.endedAt, mine.at)));
    await tx.delete(activity).where(and(eq(activity.projectId, projectId), eq(activity.at, mine.at), eq(activity.initials, by.initials)));
    await tx.insert(audit).values({ crewId: by.id, projectId, action: "undo monthly cost", before: {}, after: { added, ended }, at: now });
    return { kind: "done" };
  });
});

/** The day it went live, or is going to; null when that isn't known after all. */
export const setLaunched = Effect.fn("setLaunched")(function* (input: Mine & { rev: number; onIso: string | null }) {
  const { projectId, rev, onIso, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const p = await lockProject(tx, projectId);
    if (!p) return refused(`no project ${projectId}`);
    if (p.rev !== rev) return { kind: "stale", ...(await lastChange(tx, projectId, now)) };
    if (onIso !== null && (!/^20\d{2}-\d{2}-\d{2}$/.test(onIso) || Number.isNaN(Date.parse(onIso)))) return refused(`${onIso} isn't a day`);
    if (p.launchedOn === onIso) return { kind: "done" };
    await tx.update(project).set({ launchedOn: onIso, rev: rev + 1 }).where(eq(project.id, projectId));
    await log(tx, { projectId, by, text: onIso ? `${by.name} set the live date to ${shortDate(onIso)}` : `${by.name} took the live date off`, action: "live date", before: { launchedOn: p.launchedOn }, after: { launchedOn: onIso }, at: now });
    return { kind: "done" };
  });
});
