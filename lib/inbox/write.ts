// What the crew can do to an Inbox item (a request, or what a client wrote about their proposal), each as one
// transaction with its activity line and audit row. A reply also moves the project to waiting on the client (but for one whose work is on), gives
// it to whoever replied if nobody had it, and adds the outbox job that emails it 10 seconds later
// (lib/jobs/reply.ts), so Undo can stop it.
import { and, asc, desc, eq } from "drizzle-orm";
import { Effect } from "effect";
import { activity, attachment, audit, client, crew, message, note, project, request } from "@/lib/db/schema";
import { awaitsAnswer } from "@/lib/changes/load";
import { enqueue, reviveJob, stopJob, UNDO_MS } from "@/lib/jobs/outbox";
import { firstName } from "@/lib/platform/format";
import { unansweredIn } from "@/lib/projects/answered";
import type { Editor } from "@/lib/projects/edit";
import { attach, cantSend } from "@/lib/projects/files";
import { takenBack } from "@/lib/projects/take-back";
import { lockProject, moveTo, refused, secondsSince, transact, type Outcome } from "@/lib/projects/transact";
import { readProjectWork } from "@/lib/work/load";
import { askedPhase } from "@/lib/work/plan";
import { answeredElsewhere, replyKey } from "./load";

export const MAX_REPLY = 5000;
export const MAX_NOTE = 2000;

/**
 * Reply to the client of project `projectId` as `by`. `after` is the newest reply the writer could see (null for
 * none): if someone else has replied since, nothing is written, so a client never gets two first answers.
 *
 * `answers` is the one message of theirs it answers, or "none" for something new. Without it, it answers everything they
 * wrote before. While something they asked is still open the move stays ours.
 */
export const replyToClient = Effect.fn("replyToClient")(function* (input: { projectId: string; body: string; after: number | null; answers?: number | "none"; about?: string | null; files?: readonly string[]; by: Editor; now?: Date }) {
  const { projectId, after, answers, about = null, files = [], by } = input;
  const body = input.body.trim();
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ messageId: number; rev: number }>> => {
    if ((!body && !files.length) || body.length > MAX_REPLY) return refused(`a reply is 1 to ${MAX_REPLY} characters`);
    const p = await lockProject(tx, projectId);
    if (!p) return refused(`no project ${projectId}`);
    const [r] = await tx.select({ name: request.name, spamAt: request.spamAt }).from(request).where(eq(request.projectId, p.id));
    if (r?.spamAt) return refused(`${projectId} is spam`);
    const [c] = await tx.select({ name: client.contactName, email: client.contactEmail }).from(client).where(eq(client.id, p.clientId));
    if (!r && !c?.email) return refused(`${projectId} has no contact email to reply to`);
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

    const why = await cantSend(tx, projectId, files, { crewId: by.id });
    if (why) return refused(why);
    const said = await tx.select({ id: message.id, crewId: message.crewId, anchor: message.anchor, at: message.at, answers: message.answers, fixedAt: message.fixedAt }).from(message).where(eq(message.projectId, p.id)).orderBy(asc(message.id));
    if (typeof answers === "number" && !said.some((m) => m.id === answers && !m.crewId)) return refused(`${answers} isn't a message from ${projectId}'s client`);

    const [m] = await tx.insert(message).values({ projectId: p.id, crewId: by.id, body, anchor: about, answers: typeof answers === "number" ? answers : null, at: now }).returning();
    if (!m) throw new Error("the message insert returned nothing");
    // one that answers nothing points at itself
    if (answers === "none") await tx.update(message).set({ answers: m.id }).where(eq(message.id, m.id));
    await attach(tx, files, { messageId: m.id });
    const left = answers !== undefined && p.ball === "us" && unansweredIn([...said, { ...m, answers: answers === "none" ? m.id : answers }], await answeredElsewhere(tx, p.id)).length > 0;
    const before = { ownerId: p.ownerId, ball: p.ball, waitingSince: p.waitingSince?.toISOString() ?? null };
    // once work is on, the next move is ours whatever we answered, unless we are waiting for them to approve a phase or to answer a price:
    // a client who got "Fixed" owes us nothing, and must not run into the pause for quiet projects
    const work = p.startedAt ? await readProjectWork(tx, p.id) : null;
    const ball = left || (work && !askedPhase(work) && !(await awaitsAnswer(tx, p.id))) ? ("us" as const) : ("client" as const);
    const state = { ownerId: p.ownerId ?? by.id, ...moveTo(ball, now) };
    await tx.update(project).set({ ...state, rev: p.rev + 1 }).where(eq(project.id, p.id));
    await tx.insert(activity).values({ projectId: p.id, initials: by.initials, text: `${by.name} replied to ${firstName(r?.name ?? c?.name ?? p.name)}`, at: now });
    await tx.insert(audit).values({ crewId: by.id, projectId: p.id, action: "reply", before, after: { ...state, waitingSince: state.waitingSince?.toISOString() ?? null, messageId: m.id, rev: p.rev + 1 }, at: now });
    await enqueue(tx, { kind: "reply", key: replyKey(m.id), payload: { messageId: m.id }, runAfter: new Date(now.getTime() + UNDO_MS) });
    return { kind: "done", messageId: m.id, rev: p.rev + 1 };
  });
});

/**
 * Take back `by`'s own reply before its email goes, and put the project back as it was, but for what someone has
 * changed since. Refused once the drainer has picked the email up.
 */
export const undoReply = Effect.fn("undoReply")(function* (input: { messageId: number; by: Editor; now?: Date }) {
  const { messageId, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ body: string }>> => {
    const [m] = await tx.select().from(message).where(and(eq(message.id, messageId), eq(message.crewId, by.id)));
    if (!m) return refused(`no reply ${messageId} by ${by.id}`);
    const p = await lockProject(tx, m.projectId);
    if (!p) return refused(`no project ${m.projectId}`);
    if (!(await stopJob(tx, replyKey(m.id)))) return refused(`reply ${messageId} has gone`);
    // its files wait to be sent again
    await tx.update(attachment).set({ messageId: null }).where(eq(attachment.messageId, m.id));
    await tx.delete(message).where(eq(message.id, m.id));
    await tx.delete(activity).where(and(eq(activity.projectId, p.id), eq(activity.at, m.at), eq(activity.initials, by.initials)));
    const { ownerId, ball, waitingSince } = await takenBack(tx, p, { action: "reply", messageId: m.id }, m.at);
    const restored = { ownerId, ball };
    await tx.update(project).set({ ...restored, waitingSince, rev: p.rev + 1 }).where(eq(project.id, p.id));
    await tx.insert(audit).values({ crewId: by.id, projectId: p.id, action: "undo reply", before: { ownerId: p.ownerId, ball: p.ball }, after: restored, at: now });
    return { kind: "done", body: m.body };
  });
});

/** Send a reply whose email failed again, to the contact's address as it is now. */
export const retryReply = Effect.fn("retryReply")(function* (input: { messageId: number; by: Editor; now?: Date }) {
  const { messageId, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const [m] = await tx.select().from(message).where(eq(message.id, messageId));
    if (!m) return refused(`no reply ${messageId}`);
    if (!(await reviveJob(tx, replyKey(m.id), now))) return refused(`reply ${messageId} hasn't failed`);
    await tx.insert(audit).values({ crewId: by.id, projectId: m.projectId, action: "resend reply", before: {}, after: { messageId: m.id }, at: now });
    return { kind: "done" };
  });
});

/** A crew note on a project. The client never sees it, so it adds no activity line either. */
export const addNote = Effect.fn("addNote")(function* (input: { projectId: string; body: string; by: Editor; now?: Date }) {
  const body = input.body.trim();
  return yield* transact(async (tx): Promise<Outcome<{ noteId: number }>> => {
    if (!body || body.length > MAX_NOTE) return refused(`a note is 1 to ${MAX_NOTE} characters`);
    const [p] = await tx.select({ id: project.id }).from(project).where(eq(project.id, input.projectId));
    if (!p) return refused(`no project ${input.projectId}`);
    const [n] = await tx.insert(note).values({ projectId: p.id, crewId: input.by.id, body, at: input.now }).returning({ id: note.id });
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
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const [r] = await tx.select().from(request).where(eq(request.id, requestId));
    const p = r && (await lockProject(tx, r.projectId));
    if (!p) return refused(`no request ${requestId}`);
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
