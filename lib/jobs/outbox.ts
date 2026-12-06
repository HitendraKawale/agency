// The outbox: jobs that reach outside the database (an email, another service), stored as rows so they're
// written in the same transaction as the change that caused them and survive a crash. `/api/jobs/tick`
// drains it every minute (lib/jobs/tick.ts).
//
// A job is claimed for 5 minutes, so two drainers never run the same one, and a drainer that dies mid-job
// leaves it for the next tick. A failure is tried again after 1, 2, 4, 8 minutes (each give or take 20%);
// the 5th failure, or one that can't get better (a rejected address, a bad key), marks the job dead.
// Dead jobs stay in the table until `blank redrive <id>` sends them back.
import { and, asc, eq, isNull, lte, or, sql } from "drizzle-orm";
import { Effect, Schema } from "effect";
import { Db, type Database } from "@/lib/db/db";
import { outbox } from "@/lib/db/schema";

export const MAX_ATTEMPTS = 5;
const CLAIM_MS = 5 * 60_000;

export type Job = typeof outbox.$inferSelect;

/** A job's failure. `retryable` false sends it straight to dead. */
export class JobFailed extends Schema.TaggedError<JobFailed>()("JobFailed", {
  message: Schema.String,
  retryable: Schema.Boolean,
}) {}

/** What runs a job of each kind; `R` is the services they need. */
export type Handlers<R> = Record<string, (job: Job) => Effect.Effect<void, JobFailed, R>>;

/** The wait before attempt `attempts + 1`: 1, 2, 4, 8 minutes, each give or take 20%. */
export const backoffMs = (attempts: number, random = Math.random()) => 60_000 * 2 ** (attempts - 1) * (0.8 + 0.4 * random);

type Writer = Pick<Database, "insert">;

/**
 * Add a job in `db` (pass the transaction to write it with the change that caused it). A key that is
 * already in the outbox, pending, done or dead, adds nothing.
 */
export const enqueue = (db: Writer, job: { kind: string; key: string; payload?: Record<string, unknown>; runAfter?: Date }) =>
  db.insert(outbox).values(job).onConflictDoNothing({ target: outbox.key });

/** Claim the oldest due job, or null when none is due. */
const claim = Effect.fnUntraced(function* (now: Date) {
  const { use } = yield* Db;
  return yield* use(async (db) => {
    const due = db
      .select({ id: outbox.id })
      .from(outbox)
      .where(
        and(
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
  });
});

export type DrainResult = { done: number; retried: number; dead: number };

/**
 * Run due jobs one at a time until none is due, `limit` have run, or `budgetMs` has passed. `now` is the
 * clock (the tests pass their own).
 */
export const drain = Effect.fn("outbox.drain")(function* <R>(
  handlers: Handlers<R>,
  { limit = 20, budgetMs = 20_000, now = () => new Date() }: { limit?: number; budgetMs?: number | undefined; now?: (() => Date) | undefined } = {},
) {
  const { use } = yield* Db;
  const result: DrainResult = { done: 0, retried: 0, dead: 0 };
  const started = now().getTime();

  for (let i = 0; i < limit && now().getTime() - started < budgetMs; i++) {
    const job = yield* claim(now());
    if (!job) break;
    const handler = handlers[job.kind];
    const outcome = handler
      ? yield* handler(job).pipe(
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
