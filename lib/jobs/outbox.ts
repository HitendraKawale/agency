// The outbox: jobs that reach outside the database (an email, another service), stored as rows so they're
// written in the same transaction as the change that caused them and survive a crash. The request that queued
// a job stays to run it (`sendSoon`, lib/jobs/tick.ts); `/api/jobs/tick` drains whatever is left on the quarter hour
// after it is due (lib/jobs/sleep.ts).
//
// A job is claimed for 5 minutes, so two drainers never run the same one, and a drainer that dies mid-job
// leaves it for the next tick. A failure is due again after 1, 2, 4, 8 minutes (each give or take 20%), and goes on the
// first drain after that, which is usually the next tick;
// the 5th failure, or one that can't get better (a rejected address, a bad key), marks the job dead.
// Dead jobs stay in the table until `blank redrive <id>` sends them back.
import { and, asc, eq, isNotNull, isNull, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { Effect, Schema } from "effect";
import { Db, type Database } from "@/lib/db/db";
import { outbox } from "@/lib/db/schema";
import { heldUntil } from "./hours";

export const MAX_ATTEMPTS = 5;
/** How long an email to a client waits before it can go, so whoever sent it can undo it. */
export const UNDO_MS = 10_000;
const CLAIM_MS = 5 * 60_000;
/** The one kind that waits for everything else to go, and then goes a few at a time (lib/broadcasts/lane.ts). */
export const LAST = "broadcast";

export type Job = typeof outbox.$inferSelect;

/** A job's failure. `retryable` false sends it straight to dead. */
export class JobFailed extends Schema.TaggedError<JobFailed>()("JobFailed", {
  message: Schema.String,
  retryable: Schema.Boolean,
}) {}

/** What runs a job of each kind, at `now`; `R` is the services they need. */
export type Handlers<R> = Record<string, (job: Job, now: Date) => Effect.Effect<void, JobFailed, R>>;

/** The wait before attempt `attempts + 1`: 1, 2, 4, 8 minutes, each give or take 20%. */
export const backoffMs = (attempts: number, random = Math.random()) => 60_000 * 2 ** (attempts - 1) * (0.8 + 0.4 * random);

type Writer = Pick<Database, "insert">;

let queued = 0;
/** How many times this process has queued a job. `run` (lib/server/runtime.ts) reads it before and after a write, to know whether to stay and send. */
export const timesQueued = () => queued;
/** Say that jobs were put in the outbox, or made due again. Everything here that does calls it; so must a write of your own. */
export const markQueued = () => void queued++;

/**
 * Add a job in `db` (pass the transaction to write it with the change that caused it). A key that is
 * already in the outbox, pending, done or dead, adds nothing.
 */
export const enqueue = (db: Writer, job: { kind: string; key: string; payload?: Record<string, unknown>; runAfter?: Date }) => {
  markQueued();
  return db.insert(outbox).values(job).onConflictDoNothing({ target: outbox.key });
};

/**
 * The first moment after `since` that a pending job can run, a claimed one once its claim is up; null when there is none.
 * Without `since`, a job that is already due counts too, as one left behind by a drain that ran out of time.
 */
export const nextDue = Effect.fn("outbox.nextDue")(function* (since?: Date) {
  const { use } = yield* Db;
  const at = sql`greatest(${outbox.runAfter}, ${outbox.lockedUntil})`;
  const [row] = yield* use((db) =>
    db
      .select({ ms: sql<number | null>`(extract(epoch from min(${at})) * 1000)::float8` })
      .from(outbox)
      .where(and(isNull(outbox.doneAt), isNull(outbox.deadAt), since && sql`${at} > ${since}`)),
  );
  return row?.ms ?? null;
});

/** Claim the oldest due job among `which`, or null when none is due. */
export async function claimDue(db: Pick<Database, "select" | "update">, now: Date, which: SQL): Promise<Job | null> {
  const due = db
    .select({ id: outbox.id })
    .from(outbox)
    .where(
      and(
        which,
        isNull(outbox.doneAt),
        isNull(outbox.deadAt),
        lte(outbox.runAfter, now),
        or(isNull(outbox.lockedUntil), lte(outbox.lockedUntil, now)),
      ),
    )
    .orderBy(asc(outbox.runAfter), asc(outbox.id))
    .limit(1)
    .for("update", { skipLocked: true });
  const [job] = await db
    .update(outbox)
    .set({ lockedUntil: new Date(now.getTime() + CLAIM_MS) })
    .where(sql`${outbox.id} = (${due})`)
    .returning();
  return job ?? null;
}

const claim = Effect.fnUntraced(function* (now: Date) {
  const { use } = yield* Db;
  return yield* use((db) => claimDue(db, now, ne(outbox.kind, LAST)));
});

export type DrainResult = { done: number; retried: number; dead: number };

/**
 * Run due jobs one at a time until none is due, `limit` have run, or `budgetMs` has passed. `now` is the
 * clock (the tests pass their own). `next` picks the job; without it, anything but a broadcast.
 */
export const drain = Effect.fn("outbox.drain")(function* <R>(
  handlers: Handlers<R>,
  { limit = 20, budgetMs = 20_000, now = () => new Date(), next = claim }: { limit?: number; budgetMs?: number | undefined; now?: (() => Date) | undefined; next?: typeof claim } = {},
) {
  const { use } = yield* Db;
  const result: DrainResult = { done: 0, retried: 0, dead: 0 };
  const started = now().getTime();

  for (let i = 0; i < limit && now().getTime() - started < budgetMs; i++) {
    const job = yield* next(now());
    if (!job) break;
    // nothing automatic goes at night, and waiting for the morning isn't a try
    const morning = heldUntil(job.kind, now());
    if (morning) {
      yield* use((db) => db.update(outbox).set({ runAfter: morning, lockedUntil: null }).where(eq(outbox.id, job.id)));
      continue;
    }
    const handler = handlers[job.kind];
    const outcome = handler
      ? yield* handler(job, now()).pipe(
          Effect.as(null),
          Effect.catchTag("JobFailed", (e) => Effect.succeed(e)),
        )
      : new JobFailed({ message: `no handler for ${job.kind}`, retryable: false });

    const at = now();
    if (!outcome) {
      yield* use((db) => db.update(outbox).set({ doneAt: at, lockedUntil: null, lastError: null }).where(eq(outbox.id, job.id)));
      result.done++;
      continue;
    }
    const attempts = job.attempts + 1;
    const dead = !outcome.retryable || attempts >= MAX_ATTEMPTS;
    yield* use((db) =>
      db
        .update(outbox)
        .set({
          attempts,
          lastError: outcome.message.slice(0, 1000),
          lockedUntil: null,
          ...(dead ? { deadAt: at } : { runAfter: new Date(at.getTime() + backoffMs(attempts)) }),
        })
        .where(eq(outbox.id, job.id)),
    );
    yield* Effect.logWarning(`outbox: ${job.kind} ${job.key} failed (attempt ${attempts}${dead ? ", dead" : ""}): ${outcome.message}`);
    if (dead) result.dead++;
    else result.retried++;
  }
  return result;
});

/**
 * Take back the pending job `key`, in the transaction that undoes its change. False once a drainer has picked it
 * up: a claimed job is locked, and one that has been tried may have reached the client.
 */
export async function stopJob(tx: Pick<Database, "delete">, key: string): Promise<boolean> {
  const stopped = await tx
    .delete(outbox)
    .where(and(eq(outbox.key, key), isNull(outbox.doneAt), isNull(outbox.deadAt), isNull(outbox.lockedUntil), eq(outbox.attempts, 0)))
    .returning({ id: outbox.id });
  return stopped.length > 0;
}

/** Try the dead job `key` again from `now`, in a transaction. False when it isn't dead. */
export async function reviveJob(tx: Pick<Database, "update">, key: string, now: Date): Promise<boolean> {
  markQueued();
  const again = await tx
    .update(outbox)
    .set({ deadAt: null, attempts: 0, lockedUntil: null, runAfter: now })
    .where(and(eq(outbox.key, key), isNotNull(outbox.deadAt)))
    .returning({ id: outbox.id });
  return again.length > 0;
}

/** Send a dead job back: pending again from now, with its attempts reset. False when `id` isn't dead. */
export const redrive = Effect.fn("outbox.redrive")(function* (id: number) {
  const { use } = yield* Db;
  const rows = yield* use((db) =>
    db
      .update(outbox)
      .set({ deadAt: null, attempts: 0, runAfter: new Date(), lockedUntil: null })
      .where(and(eq(outbox.id, id), sql`${outbox.deadAt} is not null`))
      .returning({ id: outbox.id }),
  );
  return rows.length > 0;
});
