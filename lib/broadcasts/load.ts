// Broadcasts as /admin shows them. What became of each email is its outbox job's state, never a number kept beside it.
import { desc, eq, sql } from "drizzle-orm";
import { Effect } from "effect";
import { Db, type Database } from "@/lib/db/db";
import { broadcast, crew, outbox, unsubscribe } from "@/lib/db/schema";
import { LAST } from "@/lib/jobs/outbox";
import { peopleIn, type Audience, type Lists } from "./audience";
import { opening } from "./body";
import { postalAddress, readLists } from "./people";

export type BroadcastState = "draft" | "scheduled" | "sending" | "sent";
export type Tally = { sent: number; waiting: number; failed: number; /** left the list after it was sent and before their turn */ skipped: number };
export type BroadcastRecord = {
  id: number;
  subject: string;
  opening: string;
  audience: Audience;
  state: BroadcastState;
  /** who it goes to now, for a draft; who it went to, after */
  people: number;
  tally: Tally;
  /** people who left the lists from this one's link */
  left: number;
  createdIso: string;
  sendIso: string | null;
  sentIso: string | null;
};
export type Left = { email: string; from: { id: number; subject: string } | null; atIso: string };

type Row = typeof broadcast.$inferSelect;
const none: Tally = { sent: 0, waiting: 0, failed: 0, skipped: 0 };

function stateOf(b: Row, t: Tally): BroadcastState {
  if (!b.sendAt) return "draft";
  if (!b.sentAt && t.sent + t.failed + t.skipped === 0) return "scheduled";
  return t.waiting > 0 ? "sending" : "sent";
}

const jobState = sql<"sent" | "waiting" | "failed" | "skipped">`case
  when ${outbox.deadAt} is not null then 'failed'
  when ${outbox.doneAt} is null then 'waiting'
  when ${outbox.payload} ? 'skipped' then 'skipped'
  else 'sent' end`;
const broadcastOf = sql<string>`${outbox.payload}->>'broadcastId'`;

const record = (b: Row, tally: Tally, people: number, left: number): BroadcastRecord => ({
  id: b.id,
  subject: b.subject,
  opening: opening(b.body, "you"),
  audience: b.audience,
  state: stateOf(b, tally),
  people,
  tally,
  left,
  createdIso: b.createdAt.toISOString(),
  sendIso: b.sendAt?.toISOString() ?? null,
  sentIso: b.sentAt?.toISOString() ?? null,
});

/** Every broadcast, newest first, the lists as they are now and who has left them. */
export const loadBroadcasts = Effect.fn("loadBroadcasts")(function* () {
  const { use } = yield* Db;
  return yield* use(async (db: Database) => {
    const [rows, counts, gone, lists] = await Promise.all([
      db.select().from(broadcast).orderBy(desc(broadcast.id)),
      db.select({ id: broadcastOf, state: jobState, n: sql<number>`count(*)::int` }).from(outbox).where(eq(outbox.kind, LAST)).groupBy(sql`1`, sql`2`),
      db.select({ u: unsubscribe, subject: broadcast.subject }).from(unsubscribe).leftJoin(broadcast, eq(broadcast.id, unsubscribe.broadcastId)).orderBy(desc(unsubscribe.at)),
      readLists(db),
    ]);
    const tallies = new Map<number, Tally>();
    for (const c of counts) tallies.set(Number(c.id), { ...(tallies.get(Number(c.id)) ?? none), [c.state]: c.n });
    return {
      broadcasts: rows.map((b) => {
        const t = tallies.get(b.id) ?? none;
        const people = b.sendAt ? t.sent + t.waiting + t.failed + t.skipped : peopleIn(b.audience, lists).people.length;
        return record(b, t, people, gone.filter((g) => g.u.broadcastId === b.id).length);
      }),
      lists,
      gone: gone.map((g): Left => ({ email: g.u.email, from: g.u.broadcastId === null ? null : { id: g.u.broadcastId, subject: g.subject ?? "" }, atIso: g.u.at.toISOString() })),
    };
  });
});

export type Recipient = { email: string; name: string; state: "sent" | "waiting" | "failed" | "skipped"; error: string | null };
export type OneBroadcast = BroadcastRecord & { body: string; rev: number; sentBy: string | null; recipients: Recipient[]; lists: Lists; /** ours, at its foot */ address: string | null };

/** One broadcast with each person it went to, or null. */
export const loadBroadcast = Effect.fn("loadBroadcast")(function* (id: number) {
  const { use } = yield* Db;
  return yield* use(async (db: Database): Promise<OneBroadcast | null> => {
    const [row] = await db.select({ b: broadcast, sentBy: crew.name }).from(broadcast).leftJoin(crew, eq(crew.id, broadcast.sentBy)).where(eq(broadcast.id, id));
    if (!row) return null;
    const { b, sentBy } = row;
    const [jobs, left, lists, address] = await Promise.all([
      db
        .select({ email: sql<string>`${outbox.payload}->>'email'`, name: sql<string>`${outbox.payload}->>'name'`, state: jobState, error: outbox.lastError })
        .from(outbox)
        .where(sql`${outbox.kind} = ${LAST} and ${broadcastOf} = ${String(id)}`)
        .orderBy(outbox.id),
      db.$count(unsubscribe, eq(unsubscribe.broadcastId, id)),
      readLists(db),
      postalAddress(db),
    ]);
    const tally = { ...none };
    for (const j of jobs) tally[j.state]++;
    const people = b.sendAt ? jobs.length : peopleIn(b.audience, lists).people.length;
    return { ...record(b, tally, people, left), body: b.body, rev: b.rev, sentBy, recipients: jobs, lists, address };
  });
});
