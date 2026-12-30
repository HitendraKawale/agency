// One person's copy of a broadcast, and a test of one to whoever wrote it. Asked again just before it goes: someone who has
// unsubscribed since is skipped, and an address that is no longer anyone's (a client's contact was corrected) fails.
import { and, eq, isNull, sql } from "drizzle-orm";
import { Effect, Schema } from "effect";
import { audiences, type Person } from "@/lib/broadcasts/audience";
import { subjectFor } from "@/lib/broadcasts/body";
import { unsubscribeFor } from "@/lib/broadcasts/link";
import { postalAddress, readLists } from "@/lib/broadcasts/people";
import { Db, type Database } from "@/lib/db/db";
import { broadcast, crew, outbox, unsubscribe } from "@/lib/db/schema";
import Broadcast from "./emails/broadcast";
import { sendLetter } from "./letter";
import { JobFailed, type Job } from "./outbox";
import { answersTo } from "./reply-to";
import { authOrigins } from "@/lib/auth/auth";
import { REPLY_TO_ME, signOf } from "./sign";

const ToSend = Schema.Struct({ broadcastId: Schema.Number, email: Schema.String, name: Schema.String, as: Schema.Literals(["client", "referrer"]) });
const ToTest = Schema.Struct({ crewId: Schema.String, subject: Schema.String, body: Schema.String, audience: Schema.Literals(audiences) });

const read = <A>(f: (db: Database) => Promise<A>) =>
  Effect.gen(function* () {
    const { use } = yield* Db;
    return yield* use(f).pipe(Effect.mapError((e) => new JobFailed({ message: `database: ${String(e.cause)}`, retryable: true })));
  });
const unreadable = () => new JobFailed({ message: "the payload can't be read", retryable: false });

export const runBroadcast = Effect.fn("broadcast")(function* (job: Job, now: Date) {
  const to = yield* Schema.decodeUnknownEffect(ToSend)(job.payload).pipe(Effect.mapError(unreadable));
  const found = yield* read(async (db) => {
    const [row] = await db.select({ b: broadcast, name: crew.name, email: crew.email }).from(broadcast).innerJoin(crew, eq(crew.id, broadcast.sentBy)).where(eq(broadcast.id, to.broadcastId));
    if (!row) return null;
    const [left] = await db.select().from(unsubscribe).where(eq(unsubscribe.email, to.email));
    if (left) {
      await db.update(outbox).set({ payload: sql`${outbox.payload} || '{"skipped":true}'::jsonb` }).where(eq(outbox.id, job.id));
      return null;
    }
    const lists = await readLists(db);
    const known = [...lists.clients, ...lists.referrers].some((p) => p.email === to.email);
    const base = authOrigins().baseURL;
    return { ...row, known, base, replyTo: await answersTo(db, row.email), address: await postalAddress(db), sign: await signOf(db, base, row.b.sentBy, REPLY_TO_ME) };
  });
  if (!found) return;
  if (!found.known) return yield* new JobFailed({ message: "This address isn't on the list any more", retryable: false });
  const { b, name: from, replyTo, address, base, sign } = found;
  if (!replyTo) return yield* new JobFailed({ message: `${from} has no address for the answer to go to`, retryable: false });
  if (!address) return yield* new JobFailed({ message: "Add our address in Settings, Business, then send it again", retryable: false });
  // from here on it can't be taken back
  yield* read((db) => db.update(broadcast).set({ sentAt: now }).where(and(eq(broadcast.id, b.id), isNull(broadcast.sentAt))));
  const { url, headers } = unsubscribeFor(to.email, b.id);
  yield* sendLetter({ from, replyTo, to: to.email, subject: subjectFor(b.subject, to.name), body: Broadcast({ base, body: b.body, reader: to.name, sign, as: to.as, address, unsubscribeUrl: url }), headers, key: job.key });
});

export const runBroadcastTest = Effect.fn("broadcastTest")(function* (job: Job) {
  const { crewId, subject, body, audience } = yield* Schema.decodeUnknownEffect(ToTest)(job.payload).pipe(Effect.mapError(unreadable));
  const base = authOrigins().baseURL;
  const { me, address, sign } = yield* read(async (db) => ({ me: (await db.select({ name: crew.name, email: crew.email }).from(crew).where(eq(crew.id, crewId)))[0], address: await postalAddress(db), sign: await signOf(db, base, crewId, REPLY_TO_ME) }));
  if (!me?.email) return yield* new JobFailed({ message: `${crewId} has no address`, retryable: false });
  const as: Person["as"] = audience === "referrers" ? "referrer" : "client";
  const { url, headers } = unsubscribeFor(me.email, null);
  yield* sendLetter({ from: me.name, replyTo: me.email, to: me.email, subject: `Test: ${subjectFor(subject, me.name)}`, body: Broadcast({ base, body, reader: me.name, sign, as, address, unsubscribeUrl: url }), headers, key: job.key });
});
