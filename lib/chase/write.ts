// What the crew presses about a quiet client: nudge them now, take that back, and send a warning again that didn't go.
// Holding the clock is an edit like pausing (lib/projects/change.ts).
import { and, eq } from "drizzle-orm";
import { Effect } from "effect";
import { activity, audit, client, crew } from "@/lib/db/schema";
import { enqueue, reviveJob, stopJob, UNDO_MS } from "@/lib/jobs/outbox";
import { firstName, istDate } from "@/lib/platform/format";
import type { Editor } from "@/lib/projects/edit";
import { lockProject, refused, transact, type Outcome } from "@/lib/projects/transact";
import { nudgeKey, readQuiet } from "./load";

type Mine = { projectId: string; by: Editor; now?: Date };

/** Email the client what is waiting on them, 10 seconds from now. Once a day for each project, whoever presses it. */
export const nudgeClient = Effect.fn("nudgeClient")(function* ({ projectId, by, now = new Date() }: Mine) {
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const p = await lockProject(tx, projectId);
    const [q] = p ? await readQuiet(tx, istDate(now), [projectId]) : [];
    if (!p || !q) return refused(`${projectId} isn't waiting on a client we can write to`);
    if (q.nudged) return refused(`${projectId} was nudged today`);
    // the client answers to this address, so there has to be one
    const [me] = await tx.select({ email: crew.email }).from(crew).where(eq(crew.id, by.id));
    if (!me?.email) return refused(`${by.id} has no address for the answer to go to`);
    const [c] = await tx.select({ name: client.contactName }).from(client).where(eq(client.id, p.clientId));
    const key = nudgeKey(projectId, istDate(now));
    const runAfter = new Date(now.getTime() + UNDO_MS);
    // today's may have failed, and then this is it again
    if (!(await reviveJob(tx, key, runAfter))) await enqueue(tx, { kind: "nudge", key, payload: { projectId, crewId: by.id, at: now.toISOString() }, runAfter });
    await tx.insert(activity).values({ projectId, initials: by.initials, text: `${by.name} nudged ${firstName(c?.name ?? p.name)}`, at: now });
    await tx.insert(audit).values({ crewId: by.id, projectId, action: "nudge", before: {}, after: { key }, at: now });
    return { kind: "done" };
  });
});

/** Take back `by`'s own nudge before its email goes. */
export const undoNudge = Effect.fn("undoNudge")(function* ({ projectId, by, now = new Date() }: Mine) {
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const p = await lockProject(tx, projectId);
    if (!p) return refused(`no project ${projectId}`);
    const key = nudgeKey(projectId, istDate(now));
    const nudges = await tx.select({ at: audit.at, after: audit.after }).from(audit).where(and(eq(audit.projectId, projectId), eq(audit.crewId, by.id), eq(audit.action, "nudge"))).orderBy(audit.id);
    const mine = nudges.findLast((n) => n.after.key === key);
    if (!mine || !(await stopJob(tx, key))) return refused(`${projectId}'s nudge has gone`);
    await tx.delete(activity).where(and(eq(activity.projectId, projectId), eq(activity.at, mine.at), eq(activity.initials, by.initials)));
    await tx.insert(audit).values({ crewId: by.id, projectId, action: "undo nudge", before: {}, after: { key }, at: now });
    return { kind: "done" };
  });
});

/** Send the clock's last email again after it failed. Nothing more happens to the project until it has gone. */
export const resendWarning = Effect.fn("resendWarning")(function* ({ projectId, by, now = new Date() }: Mine) {
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const p = await lockProject(tx, projectId);
    const [q] = p ? await readQuiet(tx, istDate(now), [projectId]) : [];
    const next = q?.next;
    if (next?.state !== "failed" || !(await reviveJob(tx, next.key, now))) return refused(`no warning on ${projectId} has failed`);
    await tx.insert(audit).values({ crewId: by.id, projectId, action: "resend warning", before: {}, after: { key: next.key }, at: now });
    return { kind: "done" };
  });
});
