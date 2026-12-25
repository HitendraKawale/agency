// What the crew does to an application, each as one transaction with its audit row. The audit names the application by
// its number and never says who it is, because Delete has to leave nothing about them behind.
//
// A reply is kept in the outbox job that emails it (lib/jobs/applicant.ts), 10 seconds later so Undo can stop it. There is
// no table of replies: the job's payload is the record, so these jobs must not be pruned.
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { Effect } from "effect";
import { application, applicationNote, audit, crew, outbox } from "@/lib/db/schema";
import { enqueue, reviveJob, stopJob, UNDO_MS } from "@/lib/jobs/outbox";
import type { Editor } from "@/lib/projects/edit";
import { refused, secondsSince, transact, type Outcome } from "@/lib/projects/transact";
import type { Tx } from "@/lib/requests/save";
import { stepLabel, steps, type Change, type Step } from "./application";
import { withoutDetails } from "./private";

export const MAX_REPLY = 5000;
export const MAX_NOTE = 2000;
export const REPLY = "applicant";

/** The outbox jobs that are our replies to application `id`. */
export const repliesTo = (id: number) => and(eq(outbox.kind, REPLY), sql`(${outbox.payload} ->> 'applicationId')::bigint = ${id}`);

type Row = typeof application.$inferSelect;
const lock = async (tx: Tx, id: number): Promise<Row | null> => (await tx.select().from(application).where(eq(application.id, id)).for("update"))[0] ?? null;

const log = (tx: Tx, by: Editor, id: number, action: string, before: Record<string, unknown>, after: Record<string, unknown>, at: Date) =>
  tx.insert(audit).values({ crewId: by.id, projectId: null, action, before, after: { applicationId: id, ...after }, at });

/** Who got there first, from the audit. */
async function lastChange(tx: Tx, id: number, now: Date) {
  const [last] = await tx
    .select({ by: crew.name, at: audit.at })
    .from(audit)
    .innerJoin(crew, eq(crew.id, audit.crewId))
    .where(sql`${audit.after} ->> 'applicationId' = ${String(id)}`)
    .orderBy(desc(audit.id))
    .limit(1);
  return { kind: "stale" as const, by: last?.by ?? null, secondsAgo: last ? secondsSince(last.at, now) : null };
}

/** Move it to a step, or give it to someone (null for nobody), if it is still at `rev`. */
export const changeApplication = Effect.fn("changeApplication")(function* (input: { id: number; rev: number; change: Change; by: Editor; now?: Date }) {
  const { id, rev, change, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<{ rev: number }>> => {
    const a = await lock(tx, id);
    if (!a) return refused(`no application ${id}`);
    if (a.rev !== rev) return lastChange(tx, id, now);
    if (change.kind === "owner" && change.ownerId !== null) {
      const [o] = await tx.select({ id: crew.id }).from(crew).where(and(eq(crew.id, change.ownerId), isNull(crew.removedAt)));
      if (!o) return refused(`no crew member ${change.ownerId}`);
    }
    const before = change.kind === "step" ? { step: a.step } : { ownerId: a.ownerId };
    const after = change.kind === "step" ? { step: change.step } : { ownerId: change.ownerId };
    if (JSON.stringify(before) === JSON.stringify(after)) return { kind: "done", rev };
    await tx.update(application).set({ ...after, rev: rev + 1 }).where(eq(application.id, id));
    await log(tx, by, id, change.kind === "step" ? "move application" : "own application", before, after, now);
    return { kind: "done", rev: rev + 1 };
  });
}, withoutDetails);

/** What the crew say among themselves. Anyone in the crew may. */
export const noteApplication = Effect.fn("noteApplication")(function* (input: { id: number; body: string; by: Editor; now?: Date }) {
  const { id, by, now = new Date() } = input;
  const body = input.body.trim();
  return yield* transact(async (tx): Promise<Outcome<{ noteId: number }>> => {
    if (!body || body.length > MAX_NOTE) return refused(`a note is 1 to ${MAX_NOTE} characters`);
    if (!(await lock(tx, id))) return refused(`no application ${id}`);
    const [n] = await tx.insert(applicationNote).values({ applicationId: id, crewId: by.id, body, at: now }).returning({ id: applicationNote.id });
    if (!n) throw new Error("the note insert returned nothing");
    await log(tx, by, id, "note application", {}, { noteId: n.id }, now);
    return { kind: "done", noteId: n.id };
  });
}, withoutDetails);

/**
 * Write to them. `after` is the newest reply the writer could see (null for none), so nobody gets two first answers. A new
 * application becomes Talking, and goes to whoever replied if nobody had it.
 */
export const replyToApplicant = Effect.fn("replyToApplicant")(function* (input: { id: number; body: string; after: number | null; by: Editor; now?: Date }) {
  const { id, after, by, now = new Date() } = input;
  const body = input.body.trim();
  return yield* transact(async (tx): Promise<Outcome<{ replyId: number }>> => {
    if (!body || body.length > MAX_REPLY) return refused(`a reply is 1 to ${MAX_REPLY} characters`);
    const a = await lock(tx, id);
    if (!a) return refused(`no application ${id}`);
    const [last] = await tx.select({ id: outbox.id }).from(outbox).where(repliesTo(id)).orderBy(desc(outbox.id)).limit(1);
    if ((last?.id ?? null) !== after) return lastChange(tx, id, now);
    // their answer goes to this address, so there has to be one
    const [me] = await tx.select({ email: crew.email }).from(crew).where(eq(crew.id, by.id));
    if (!me?.email) return refused(`${by.id} has no address for the answer to go to`);

    const before = { step: a.step, ownerId: a.ownerId };
    const set = { step: a.step === "new" ? ("talking" as const) : a.step, ownerId: a.ownerId ?? by.id };
    await tx.update(application).set({ ...set, rev: a.rev + 1 }).where(eq(application.id, id));
    const key = `${REPLY}:${crypto.randomUUID()}`;
    await enqueue(tx, { kind: REPLY, key, payload: { applicationId: id, crewId: by.id, body, atIso: now.toISOString(), before, set }, runAfter: new Date(now.getTime() + UNDO_MS) });
    const [job] = await tx.select({ id: outbox.id }).from(outbox).where(eq(outbox.key, key));
    if (!job) throw new Error("the reply's job wasn't written");
    await log(tx, by, id, "reply to application", before, { ...set, replyId: job.id }, now);
    return { kind: "done", replyId: job.id };
  });
}, withoutDetails);

/** Our reply in the outbox, and what it says. */
async function replyJob(tx: Tx, replyId: number) {
  const [job] = await tx.select().from(outbox).where(and(eq(outbox.id, replyId), eq(outbox.kind, REPLY)));
  return job && { key: job.key, ...readReply(job.payload) };
}

type Was = { step: Step; ownerId: string | null };
const wasIn = (v: unknown): Was | null => {
  if (typeof v !== "object" || v === null || !("step" in v) || !("ownerId" in v)) return null;
  const step = steps.find((s) => s === v.step);
  return step ? { step, ownerId: typeof v.ownerId === "string" ? v.ownerId : null } : null;
};
export const readReply = (p: Record<string, unknown>) => ({
  applicationId: Number(p.applicationId),
  crewId: String(p.crewId),
  body: String(p.body),
  atIso: String(p.atIso),
  before: wasIn(p.before),
  set: wasIn(p.set),
});

/**
 * Take back `by`'s own reply before it goes. What it set goes back too, but for what someone has changed since. When
 * someone has replied after it, nothing goes back until theirs is undone as well.
 */
export const undoApplicantReply = Effect.fn("undoApplicantReply")(function* (input: { replyId: number; by: Editor; now?: Date }) {
  const { replyId, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<{ body: string }>> => {
    const r = await replyJob(tx, replyId);
    if (!r || r.crewId !== by.id) return refused(`no reply ${replyId} by ${by.id}`);
    const a = await lock(tx, r.applicationId);
    if (!a) return refused(`no application ${r.applicationId}`);
    if (!(await stopJob(tx, r.key))) return refused(`reply ${replyId} has gone`);
    const [later] = await tx.select({ id: outbox.id, payload: outbox.payload }).from(outbox).where(and(repliesTo(a.id), gt(outbox.id, replyId))).orderBy(outbox.id).limit(1);
    if (later) {
      // theirs puts back what this one would have, for what it didn't set itself
      const { before } = readReply(later.payload);
      const was = before && r.before && { step: r.set?.step === before.step ? r.before.step : before.step, ownerId: r.set?.ownerId === before.ownerId ? r.before.ownerId : before.ownerId };
      await tx.update(outbox).set({ payload: { ...later.payload, before: was } }).where(eq(outbox.id, later.id));
      await log(tx, by, a.id, "undo reply to application", {}, { replyId }, now);
      return { kind: "done", body: r.body };
    }
    const back: Was = {
      step: r.before && r.set?.step === a.step ? r.before.step : a.step,
      ownerId: r.before && r.set?.ownerId === a.ownerId ? r.before.ownerId : a.ownerId,
    };
    await tx.update(application).set({ ...back, rev: a.rev + 1 }).where(eq(application.id, a.id));
    await log(tx, by, a.id, "undo reply to application", { step: a.step, ownerId: a.ownerId }, { ...back, replyId }, now);
    return { kind: "done", body: r.body };
  });
}, withoutDetails);

/** Send a reply whose email failed again. */
export const retryApplicantReply = Effect.fn("retryApplicantReply")(function* (input: { replyId: number; by: Editor; now?: Date }) {
  const { replyId, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const r = await replyJob(tx, replyId);
    if (!r) return refused(`no reply ${replyId}`);
    if (!(await reviveJob(tx, r.key, now))) return refused(`reply ${replyId} hasn't failed`);
    await log(tx, by, r.applicationId, "resend reply to application", {}, { replyId }, now);
    return { kind: "done" };
  });
}, withoutDetails);

/**
 * Remove the application, its notes and our replies to it, for good. Only an admin may, checked here again. What stays is
 * the audit's numbers: that application 12 was moved, and that it was deleted.
 */
export const deleteApplication = Effect.fn("deleteApplication")(function* (input: { id: number; by: Editor; now?: Date }) {
  const { id, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const [me] = await tx.select({ role: crew.role }).from(crew).where(and(eq(crew.id, by.id), isNull(crew.removedAt)));
    if (me?.role !== "admin") return refused(`${by.id} is not an admin`);
    const a = await lock(tx, id);
    if (!a) return refused(`no application ${id}`);
    await tx.delete(outbox).where(repliesTo(id));
    await tx.delete(applicationNote).where(eq(applicationNote.applicationId, id));
    await tx.delete(application).where(eq(application.id, id));
    await log(tx, by, id, `delete application`, { step: stepLabel[a.step] }, {}, now);
    return { kind: "done" };
  });
}, withoutDetails);
