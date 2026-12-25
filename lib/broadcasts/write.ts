// Everything that happens to a broadcast, each as one transaction with an audit row: write it, send yourself a test, send it
// now or at a time, take it back until it starts, try the failed ones again, and leave the list.
//
// Sending puts one job in the outbox for each person, `broadcast:<id>:<hash of the address>`, so nobody gets it twice, and
// freezes the words: the emails are drawn from this row as they go (lib/jobs/broadcast.ts).
import { createHash } from "node:crypto";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { Effect } from "effect";
import { audit, broadcast, crew, outbox, unsubscribe } from "@/lib/db/schema";
import { enqueue, LAST, markQueued, reviveJob, UNDO_MS } from "@/lib/jobs/outbox";
import type { Editor } from "@/lib/projects/edit";
import { refused, transact, type Outcome } from "@/lib/projects/transact";
import type { Tx } from "@/lib/requests/save";
import { peopleIn, type Audience } from "./audience";
import { MAX_BODY, MAX_SUBJECT, missing, NO_ADDRESS } from "./body";
import { TEST } from "./lane";
import { postalAddress, readLists } from "./people";

/** how far ahead one can be set */
const FURTHEST_MS = 90 * 86_400_000;

const jobKey = (id: number, email: string) => `broadcast:${id}:${createHash("sha256").update(email).digest("hex").slice(0, 32)}`;
const jobsOf = (id: number) => and(eq(outbox.kind, LAST), sql`${outbox.payload}->>'broadcastId' = ${String(id)}`);

async function locked(tx: Tx, id: number) {
  const [b] = await tx.select().from(broadcast).where(eq(broadcast.id, id)).for("update");
  return b ?? null;
}
const stale = { kind: "stale", by: null, secondsAgo: null } as const;

/** Start one, or go back to the one `by` started and left empty. */
export const newBroadcast = Effect.fn("newBroadcast")(function* (input: { by: Editor; now?: Date }) {
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ id: number }>> => {
    const [empty] = await tx
      .select({ id: broadcast.id })
      .from(broadcast)
      .where(and(eq(broadcast.createdBy, input.by.id), eq(broadcast.subject, ""), eq(broadcast.body, "")))
      .limit(1);
    if (empty) return { kind: "done", id: empty.id };
    const [b] = await tx.insert(broadcast).values({ createdBy: input.by.id, createdAt: now }).returning({ id: broadcast.id });
    if (!b) throw new Error("the broadcast insert returned nothing");
    await tx.insert(audit).values({ crewId: input.by.id, action: "new broadcast", before: {}, after: { broadcastId: b.id }, at: now });
    return { kind: "done", id: b.id };
  });
});

export type Written = { subject: string; body: string; audience: Audience };

/** Save a draft, if it is still the one that was being edited (`rev`). */
export const saveBroadcast = Effect.fn("saveBroadcast")(function* (input: { id: number; rev: number; content: Written }) {
  const { id, rev, content } = input;
  return yield* transact(async (tx): Promise<Outcome<{ rev: number }>> => {
    if (content.subject.length > MAX_SUBJECT || content.body.length > MAX_BODY) return refused("too long");
    const b = await locked(tx, id);
    if (!b) return refused(`no broadcast ${id}`);
    if (b.rev !== rev || b.sendAt) return stale;
    await tx.update(broadcast).set({ subject: content.subject, body: content.body, audience: content.audience, rev: rev + 1 }).where(eq(broadcast.id, id));
    return { kind: "done", rev: rev + 1 };
  });
});

/** Throw away a draft. One that was sent stays. */
export const deleteBroadcast = Effect.fn("deleteBroadcast")(function* (input: { id: number; by: Editor; now?: Date }) {
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const b = await locked(tx, input.id);
    if (!b) return { kind: "done" };
    if (b.sendAt) return refused(`broadcast ${b.id} was sent`);
    await tx.delete(broadcast).where(eq(broadcast.id, b.id));
    await tx.insert(audit).values({ crewId: input.by.id, action: "delete broadcast", before: { broadcastId: b.id, subject: b.subject }, after: {}, at: input.now });
    return { kind: "done" };
  });
});

/** Email the draft to whoever asks, as it is at `rev`. The same words with the same address of ours go once; a test that failed goes again. */
export const testBroadcast = Effect.fn("testBroadcast")(function* (input: { id: number; rev: number; by: Editor; now?: Date }) {
  const { id, rev, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ to: string; already: boolean }>> => {
    const b = await locked(tx, id);
    if (!b) return refused(`no broadcast ${id}`);
    if (b.rev !== rev) return stale;
    const why = missing(b);
    if (why) return refused(why);
    const [me] = await tx.select({ email: crew.email }).from(crew).where(eq(crew.id, by.id));
    if (!me?.email) return refused(`${by.id} has no address`);
    const address = createHash("sha256").update((await postalAddress(tx)) ?? "").digest("hex").slice(0, 8);
    const key = `${TEST}:${id}:${rev}:${by.id}:${address}`;
    const added = await enqueue(tx, { kind: TEST, key, payload: { crewId: by.id, subject: b.subject, body: b.body, audience: b.audience }, runAfter: now }).returning({ id: outbox.id });
    const already = added.length === 0 && !(await reviveJob(tx, key, now));
    return { kind: "done", to: me.email, already };
  });
});

/**
 * Send it to everyone in its audience, 10 seconds from now or at `at`. `seen` is every address the confirm showed: when
 * the list has changed since, nothing is sent and they look again.
 */
export const sendBroadcast = Effect.fn("sendBroadcast")(function* (input: { id: number; rev: number; seen: readonly string[]; at: Date | null; by: Editor; now?: Date }) {
  const { id, rev, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ people: number }>> => {
    const b = await locked(tx, id);
    if (!b) return refused(`no broadcast ${id}`);
    if (b.rev !== rev || b.sendAt) return stale;
    const why = missing(b);
    if (why) return refused(why);
    if (input.at && (input.at <= now || input.at.getTime() - now.getTime() > FURTHEST_MS)) return refused(`${input.at.toISOString()} isn't in the next 90 days`);
    // answers go to whoever sent it
    const [me] = await tx.select({ email: crew.email }).from(crew).where(eq(crew.id, by.id));
    if (!me?.email) return refused(`${by.id} has no address for answers to go to`);
    if (!(await postalAddress(tx))) return refused(NO_ADDRESS);
    const { people } = peopleIn(b.audience, await readLists(tx));
    if (people.length === 0) return refused("nobody to send it to");
    const seen = new Set(input.seen);
    if (seen.size !== people.length || people.some((p) => !seen.has(p.email))) return stale;

    const sendAt = input.at ?? new Date(now.getTime() + UNDO_MS);
    await tx.update(broadcast).set({ sendAt, sentBy: by.id, rev: rev + 1 }).where(eq(broadcast.id, id));
    markQueued();
    await tx.insert(outbox).values(people.map((p) => ({ kind: LAST, key: jobKey(id, p.email), payload: { broadcastId: id, email: p.email, name: p.name, as: p.as }, runAfter: sendAt })));
    await tx.insert(audit).values({ crewId: by.id, action: "send broadcast", before: {}, after: { broadcastId: id, people: people.length, sendAt: sendAt.toISOString() }, at: now });
    return { kind: "done", people: people.length };
  });
});

/** Take it back before the first email goes: it is a draft again. Refused once one has been picked up. */
export const cancelBroadcast = Effect.fn("cancelBroadcast")(function* (input: { id: number; by: Editor; now?: Date }) {
  const { id, by } = input;
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const b = await locked(tx, id);
    if (!b) return refused(`no broadcast ${id}`);
    if (!b.sendAt) return { kind: "done" };
    const jobs = await tx.select().from(outbox).where(jobsOf(id)).for("update");
    if (b.sentAt || jobs.some((j) => j.lockedUntil || j.attempts > 0 || j.doneAt || j.deadAt)) return refused(`broadcast ${id} has started`);
    await tx.delete(outbox).where(jobsOf(id));
    await tx.update(broadcast).set({ sendAt: null, sentBy: null, rev: b.rev + 1 }).where(eq(broadcast.id, id));
    await tx.insert(audit).values({ crewId: by.id, action: "cancel broadcast", before: { broadcastId: id, sendAt: b.sendAt.toISOString(), people: jobs.length }, after: {}, at: input.now });
    return { kind: "done" };
  });
});

/** Send the ones that failed again. */
export const retryBroadcast = Effect.fn("retryBroadcast")(function* (input: { id: number; by: Editor; now?: Date }) {
  const { id, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ people: number }>> => {
    const again = await tx
      .update(outbox)
      .set({ deadAt: null, attempts: 0, lockedUntil: null, runAfter: now })
      .where(and(jobsOf(id), isNotNull(outbox.deadAt)))
      .returning({ id: outbox.id });
    if (again.length === 0) return refused(`nothing of broadcast ${id} has failed`);
    markQueued();
    await tx.insert(audit).values({ crewId: by.id, action: "resend broadcast", before: {}, after: { broadcastId: id, people: again.length }, at: now });
    return { kind: "done", people: again.length };
  });
});

/** No more broadcasts to this address, or `on` again. It is the person's own doing, from their link, so it has no audit row. */
export const setUnsubscribed = Effect.fn("setUnsubscribed")(function* (input: { email: string; broadcastId: number | null; off: boolean; now?: Date }) {
  const { email, off } = input;
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    if (!off) {
      await tx.delete(unsubscribe).where(eq(unsubscribe.email, email));
      return { kind: "done" };
    }
    const from = input.broadcastId === null ? undefined : (await tx.select({ id: broadcast.id }).from(broadcast).where(eq(broadcast.id, input.broadcastId)))[0];
    await tx.insert(unsubscribe).values({ email, broadcastId: from?.id ?? null, at: input.now }).onConflictDoNothing();
    return { kind: "done" };
  });
});
