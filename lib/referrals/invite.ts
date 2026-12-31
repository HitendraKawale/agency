// A referrer asks for someone to refer people too (from their home in /c), and the crew says yes or no (/admin/referrals,
// `money`). Nothing reaches the person invited until the crew says yes: that makes them a referrer with their own link and
// emails them 10 s later (`referral-invite:<id>`, lib/jobs/referral-invite.ts), so Undo can take both back. A no only shows
// on the referrer's home. The referrer is never told whether the address is already a client, a referrer or the crew; only
// the crew's peek says so, so the form can't be used to find out who our clients are.
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { Effect } from "effect";
import { Db, type Database } from "@/lib/db/db";
import { audit, client, crew, referralCut, referralInvite, referrer } from "@/lib/db/schema";
import { enqueue, stopJob, UNDO_MS } from "@/lib/jobs/outbox";
import { istDate } from "@/lib/platform/format";
import type { Editor } from "@/lib/projects/edit";
import { refused, transact, type Outcome } from "@/lib/projects/transact";
import type { Tx } from "@/lib/requests/save";
import { inviteKey, MAX_WAITING, wrongInvite, type InviteAnswer, type SentInvite } from "./invite-rules";
import { oneAtATime } from "./credit";
import { insertReferrer } from "./write";

export { inviteKey, MAX_WAITING, wrongInvite, type InviteAnswer, type SentInvite };

/** `referrerId` asks for `name` to refer people too. Refused with words for the referrer. */
export const askInvite = Effect.fn("askInvite")(function* (input: { referrerId: string; name: string; email: string; note: string; now?: Date }) {
  const now = input.now ?? new Date();
  const d = { name: input.name.trim(), email: input.email.trim().toLowerCase(), note: input.note.trim() };
  return yield* transact(async (tx): Promise<Outcome<{ id: number }>> => {
    const wrong = wrongInvite(d);
    if (wrong) return refused(wrong);
    const [r] = await tx.select().from(referrer).where(eq(referrer.id, input.referrerId)).for("update");
    if (!r || r.endedAt) return refused("Your link has ended, so you can't invite anyone. Write to us if that's wrong.");
    if (r.email && r.email.toLowerCase() === d.email) return refused("That's your own address.");
    const waiting = await tx.select({ id: referralInvite.id, email: referralInvite.email }).from(referralInvite).where(and(eq(referralInvite.invitedBy, r.id), isNull(referralInvite.answer)));
    if (waiting.some((w) => w.email === d.email)) return refused("You've invited them already. Our crew will answer soon.");
    if (waiting.length >= MAX_WAITING) return refused(`You have ${MAX_WAITING} invites waiting for our crew. Invite more once they've answered.`);
    const [row] = await tx.insert(referralInvite).values({ invitedBy: r.id, ...d, at: now }).returning({ id: referralInvite.id });
    if (!row) throw new Error("the invite insert returned nothing");
    return { kind: "done", id: row.id };
  });
});

/** What `referrerId` has invited, newest first; a no shows for 30 days. */
export async function readInvitesBy(db: Pick<Database, "select">, referrerId: string, now = new Date()): Promise<SentInvite[]> {
  const rows = await db.select().from(referralInvite).where(eq(referralInvite.invitedBy, referrerId)).orderBy(desc(referralInvite.at), desc(referralInvite.id));
  const month = now.getTime() - 30 * 24 * 60 * 60 * 1000;
  return rows.filter((r) => r.answer !== "no" || (r.answeredAt?.getTime() ?? 0) > month).map((r) => ({ id: r.id, name: r.name, atIso: istDate(r.at), answer: r.answer }));
}

/** An invite as the crew sees it: who asked, what they said, and whether the address is someone we already know. */
export type WaitingInvite = { id: number; name: string; email: string; note: string; atIso: string; by: { id: string; name: string; clientName: string | null }; known: string | null };

/** The invites nobody in the crew has answered, oldest first. */
export async function readWaitingInvites(db: Pick<Database, "select">): Promise<WaitingInvite[]> {
  const rows = await db
    .select({ i: referralInvite, byName: referrer.name, byClient: client.name })
    .from(referralInvite)
    .innerJoin(referrer, eq(referrer.id, referralInvite.invitedBy))
    .leftJoin(client, eq(client.id, referrer.clientId))
    .where(isNull(referralInvite.answer))
    .orderBy(asc(referralInvite.at));
  return Promise.all(
    rows.map(async ({ i, byName, byClient }) => ({
      id: i.id,
      name: i.name,
      email: i.email,
      note: i.note,
      atIso: istDate(i.at),
      by: { id: i.invitedBy, name: byName, clientName: byClient },
      known: await knownAs(db, i.email),
    })),
  );
}

/** Who `email` already is to us, in words for the crew; null for nobody. */
async function knownAs(db: Pick<Database, "select">, email: string): Promise<string | null> {
  const same = (col: Parameters<typeof sql>[1]) => sql`lower(${col}) = ${email}`;
  const [[c], [r], [m]] = await Promise.all([
    db.select({ name: client.name }).from(client).where(same(client.contactEmail)).limit(1),
    db.select({ name: referrer.name, endedAt: referrer.endedAt }).from(referrer).where(same(referrer.email)).limit(1),
    db.select({ name: crew.name }).from(crew).where(same(crew.email)).limit(1),
  ]);
  if (m) return `${m.name} on our crew uses this address.`;
  if (r) return r.endedAt ? `${r.name} was a referrer with this address, and was ended.` : `${r.name} is a referrer already, with this address.`;
  if (c) return `This is ${c.name}'s address. Saying yes makes them a referrer too.`;
  return null;
}

async function lockInvite(tx: Tx, id: number) {
  const [row] = await tx.select().from(referralInvite).where(eq(referralInvite.id, id)).for("update");
  return row ?? null;
}

/** The crew answers an invite. Yes makes the referrer and queues their email 10 s later; both can be taken back with `undoInviteAnswer`. */
export const answerInvite = Effect.fn("answerInvite")(function* (input: { id: number; answer: InviteAnswer; by: Editor; now?: Date }) {
  const { id, answer, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ referrerId: string | null }>> => {
    await oneAtATime(tx);
    const i = await lockInvite(tx, id);
    if (!i) return refused(`no invite ${id}`);
    if (i.answer) return refused("Someone in the crew has answered it already.");
    let referrerId: string | null = null;
    if (answer === "yes") {
      const [taken] = await tx.select({ id: referrer.id }).from(referrer).where(sql`lower(${referrer.email}) = ${i.email}`);
      if (taken) return refused("They are a referrer already, so there's nothing to say yes to. Say no thanks.");
      const [inviter] = await tx.select({ name: referrer.name }).from(referrer).where(eq(referrer.id, i.invitedBy));
      referrerId = await insertReferrer(tx, { name: i.name, email: i.email, clientId: null, takes: "upi", note: inviter ? `Invited by ${inviter.name}` : "" }, by.id, now);
      await enqueue(tx, { kind: "referral-invite", key: inviteKey(i.id), payload: { inviteId: i.id, referrerId }, runAfter: new Date(now.getTime() + UNDO_MS) });
    }
    await tx.update(referralInvite).set({ answer, answeredBy: by.id, answeredAt: now, referrerId }).where(eq(referralInvite.id, i.id));
    await tx.insert(audit).values({ crewId: by.id, projectId: null, action: answer === "yes" ? "invite yes" : "invite no", before: {}, after: { inviteId: i.id, referrerId, invitedBy: i.invitedBy }, at: now });
    return { kind: "done", referrerId };
  });
});

/** Undo, within its 10 seconds: the invite is waiting again, and a yes's referrer and email are gone. */
export const undoInviteAnswer = Effect.fn("undoInviteAnswer")(function* (input: { id: number; by: Editor; now?: Date }) {
  const { id, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const i = await lockInvite(tx, id);
    if (!i?.answer) return refused(`invite ${id} isn't answered`);
    if (!i.answeredAt || now.getTime() - i.answeredAt.getTime() > UNDO_MS + 5_000) return refused("It's too late to take that back.");
    if (i.answer === "yes") {
      if (!(await stopJob(tx, inviteKey(i.id)))) return refused("The email has gone already.");
      await tx.update(referralInvite).set({ answer: null, answeredBy: null, answeredAt: null, referrerId: null }).where(eq(referralInvite.id, i.id));
      if (i.referrerId) await tx.delete(referralCut).where(eq(referralCut.referrerId, i.referrerId));
      if (i.referrerId) await tx.delete(referrer).where(eq(referrer.id, i.referrerId));
    } else {
      await tx.update(referralInvite).set({ answer: null, answeredBy: null, answeredAt: null }).where(eq(referralInvite.id, i.id));
    }
    await tx.insert(audit).values({ crewId: by.id, projectId: null, action: "undo invite answer", before: { answer: i.answer, referrerId: i.referrerId }, after: { inviteId: i.id }, at: now });
    return { kind: "done" };
  });
});

/** The invites the crew hasn't answered, for /admin/referrals. */
export const loadWaitingInvites = Effect.fn("loadWaitingInvites")(function* () {
  const { use } = yield* Db;
  return yield* use((db) => readWaitingInvites(db));
});
