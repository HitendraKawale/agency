// What the crew can do to an Inbox item (a stored request), each as one transaction with its activity line and
// audit row. A reply also moves the project to waiting on the client, gives it to whoever replied if nobody had
// it, and adds the outbox job that emails it 10 seconds later (lib/jobs/reply.ts), so Undo can stop it.
import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { Effect } from "effect";
import { Db } from "@/lib/db/db";
import { activity, audit, crew, message, note, outbox, project, request } from "@/lib/db/schema";
import { enqueue } from "@/lib/jobs/outbox";
import { firstName } from "@/lib/platform/format";
import { EditRefused, StaleEdit, type Editor } from "@/lib/projects/edit";
import type { Tx } from "@/lib/requests/save";
import { replyKey } from "./load";

/** How long a reply waits before its email can go. */
export const UNDO_MS = 10_000;
export const MAX_REPLY = 5000;
export const MAX_NOTE = 2000;

type Refusal = { kind: "refused"; reason: string } | { kind: "stale"; by: string | null; secondsAgo: number | null };
type Outcome<A> = ({ kind: "done" } & A) | Refusal;

const refused = (reason: string): Refusal => ({ kind: "refused", reason });

/** Run `f` in one transaction and turn a refusal into its error. */
const write = Effect.fnUntraced(function* <A extends object>(f: (tx: Tx) => Promise<Outcome<A>>) {
  const { use } = yield* Db;
  const outcome = yield* use((db) => db.transaction(f));
  if (outcome.kind === "refused") return yield* new EditRefused({ reason: outcome.reason });
  if (outcome.kind === "stale") return yield* new StaleEdit({ by: outcome.by, secondsAgo: outcome.secondsAgo });
  return outcome;
});

/** The request and its project, the project locked until the transaction ends. */
async function lock(tx: Tx, requestId: number) {
  const [r] = await tx.select().from(request).where(eq(request.id, requestId));
  if (!r) return null;
  const [p] = await tx.select().from(project).where(eq(project.id, r.projectId)).for("update");
  return p ? { r, p } : null;
}

const secondsSince = (then: Date, now: Date) => Math.max(0, Math.round((now.getTime() - then.getTime()) / 1000));

/**
 * Reply to request `requestId` as `by`. `after` is the newest reply the writer could see (null for none): if
 * someone else has replied since, nothing is written, so a client never gets two first answers.
 */
export const replyToRequest = Effect.fn("replyToRequest")(function* (input: { requestId: number; body: string; after: number | null; by: Editor; now?: Date }) {
  const { requestId, after, by } = input;
  const body = input.body.trim();
  const now = input.now ?? new Date();
  return yield* write(async (tx): Promise<Outcome<{ messageId: number }>> => {
    if (!body || body.length > MAX_REPLY) return refused(`a reply is 1 to ${MAX_REPLY} characters`);
    const found = await lock(tx, requestId);
    if (!found) return refused(`no request ${requestId}`);
    const { r, p } = found;
    if (r.spamAt) return refused(`request ${requestId} is spam`);
    const [last] = await tx
      .select({ id: message.id, at: message.at, name: crew.name })
      .from(message)
      .innerJoin(crew, eq(crew.id, message.crewId))
      .where(eq(message.projectId, p.id))
      .orderBy(desc(message.id))
      .limit(1);
    if ((last?.id ?? null) !== after) return { kind: "stale", by: last?.name ?? null, secondsAgo: last ? secondsSince(last.at, now) : null };
    // the client answers to this address, so there has to be one
    const [me] = await tx.select({ email: crew.email }).from(crew).where(eq(crew.id, by.id));
    if (!me?.email) return refused(`${by.id} has no address for the answer to go to`);

    const [m] = await tx.insert(message).values({ projectId: p.id, crewId: by.id, body, at: now }).returning({ id: message.id });
    if (!m) throw new Error("the message insert returned nothing");
    const before = { ownerId: p.ownerId, ball: p.ball };
    const state = { ownerId: p.ownerId ?? by.id, ball: "client" as const };
    await tx.update(project).set({ ...state, rev: p.rev + 1 }).where(eq(project.id, p.id));
    await tx.insert(activity).values({ projectId: p.id, initials: by.initials, text: `${by.name} replied to ${firstName(r.name)}`, at: now });
    await tx.insert(audit).values({ crewId: by.id, projectId: p.id, action: "reply", before, after: { ...state, messageId: m.id, rev: p.rev + 1 }, at: now });
    await enqueue(tx, { kind: "reply", key: replyKey(m.id), payload: { messageId: m.id }, runAfter: new Date(now.getTime() + UNDO_MS) });
    return { kind: "done", messageId: m.id };
  });
});

/**
 * Take back `by`'s own reply before its email goes, and put the project back as it was if nobody has changed it
 * since. Refused once the drainer has picked the email up.
 */
export const undoReply = Effect.fn("undoReply")(function* (input: { messageId: number; by: Editor; now?: Date }) {
  const { messageId, by } = input;
  const now = input.now ?? new Date();
  return yield* write(async (tx): Promise<Outcome<{ body: string }>> => {
    const [m] = await tx.select().from(message).where(and(eq(message.id, messageId), eq(message.crewId, by.id)));
    if (!m) return refused(`no reply ${messageId} by ${by.id}`);
    const [p] = await tx.select().from(project).where(eq(project.id, m.projectId)).for("update");
    if (!p) return refused(`no project ${m.projectId}`);
    // a claimed job is locked, and one that has been tried may have reached the client: neither is ours to stop
    const stopped = await tx
      .delete(outbox)
      .where(and(eq(outbox.key, replyKey(m.id)), isNull(outbox.doneAt), isNull(outbox.deadAt), isNull(outbox.lockedUntil), eq(outbox.attempts, 0)))
      .returning({ id: outbox.id });
    if (stopped.length === 0) return refused(`reply ${messageId} has gone`);
    await tx.delete(message).where(eq(message.id, m.id));
    await tx.delete(activity).where(and(eq(activity.projectId, p.id), eq(activity.at, m.at), eq(activity.initials, by.initials)));

    const [replied] = await tx
      .select({ before: audit.before, after: audit.after })
      .from(audit)
      .where(and(eq(audit.projectId, p.id), eq(audit.action, "reply"), sql`${audit.after}->>'messageId' = ${String(m.id)}`));
    const untouched = replied?.after.rev === p.rev;
    const was = replied?.before;
    const restored =
      untouched && was ? { ownerId: typeof was.ownerId === "string" ? was.ownerId : null, ball: was.ball === "client" ? ("client" as const) : ("us" as const) } : { ownerId: p.ownerId, ball: p.ball };
    await tx.update(project).set({ ...restored, rev: p.rev + 1 }).where(eq(project.id, p.id));
    await tx.insert(audit).values({ crewId: by.id, projectId: p.id, action: "undo reply", before: { ownerId: p.ownerId, ball: p.ball }, after: restored, at: now });
    return { kind: "done", body: m.body };
  });
});

/** Send a reply whose email failed again, to the contact's address as it is now. */
export const retryReply = Effect.fn("retryReply")(function* (input: { messageId: number; by: Editor; now?: Date }) {
  const { messageId, by } = input;
  const now = input.now ?? new Date();
  return yield* write(async (tx): Promise<Outcome<object>> => {
    const [m] = await tx.select().from(message).where(eq(message.id, messageId));
    if (!m) return refused(`no reply ${messageId}`);
    const again = await tx
      .update(outbox)
      .set({ deadAt: null, attempts: 0, lockedUntil: null, runAfter: now })
      .where(and(eq(outbox.key, replyKey(m.id)), isNotNull(outbox.deadAt)))
      .returning({ id: outbox.id });
    if (again.length === 0) return refused(`reply ${messageId} hasn't failed`);
    await tx.insert(audit).values({ crewId: by.id, projectId: m.projectId, action: "resend reply", before: {}, after: { messageId: m.id }, at: now });
    return { kind: "done" };
  });
});

/** A crew note on the request's project. The client never sees it, so it adds no activity line either. */
export const addNote = Effect.fn("addNote")(function* (input: { requestId: number; body: string; by: Editor; now?: Date }) {
  const body = input.body.trim();
  return yield* write(async (tx): Promise<Outcome<{ noteId: number }>> => {
    if (!body || body.length > MAX_NOTE) return refused(`a note is 1 to ${MAX_NOTE} characters`);
    const [r] = await tx.select({ projectId: request.projectId }).from(request).where(eq(request.id, input.requestId));
    if (!r) return refused(`no request ${input.requestId}`);
    const [n] = await tx.insert(note).values({ projectId: r.projectId, crewId: input.by.id, body, at: input.now }).returning({ id: note.id });
    if (!n) throw new Error("the note insert returned nothing");
    return { kind: "done", noteId: n.id };
  });
});

/**
 * Mark a request spam, or put it back. Spam leaves the Inbox, the Pipeline and the digest; nothing is deleted.
 * A shared project stops being shared, so a spammer who signed in is out, and putting it back doesn't reshare it.
 */
export const setSpam = Effect.fn("setSpam")(function* (input: { requestId: number; spam: boolean; by: Editor; now?: Date }) {
  const { requestId, spam, by } = input;
  const now = input.now ?? new Date();
  return yield* write(async (tx): Promise<Outcome<object>> => {
    const found = await lock(tx, requestId);
    if (!found) return refused(`no request ${requestId}`);
    const { r, p } = found;
    if (Boolean(r.spamAt) === spam) return { kind: "done" };
    const spamAt = spam ? now : null;
    const sharedAt = spam ? null : p.sharedAt;
    await tx.update(request).set({ spamAt }).where(eq(request.id, r.id));
    await tx.update(project).set({ sharedAt, rev: p.rev + 1 }).where(eq(project.id, p.id));
    await tx.insert(activity).values({ projectId: p.id, initials: by.initials, text: spam ? `${by.name} marked it as spam` : `${by.name} put it back from spam`, at: now });
    await tx.insert(audit).values({
      crewId: by.id,
      projectId: p.id,
      action: spam ? "spam" : "not spam",
      before: { spamAt: r.spamAt?.toISOString() ?? null, sharedAt: p.sharedAt?.toISOString() ?? null },
      after: { spamAt: spamAt?.toISOString() ?? null, sharedAt: sharedAt?.toISOString() ?? null },
      at: now,
    });
    return { kind: "done" };
  });
});
