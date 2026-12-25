// What an admin does with jobs that have given up, from /admin/jobs: send them again, or dismiss them. The outbox row is
// never deleted, because its key is what stops the same email being enqueued twice and other pages read "Not sent" from
// it. So a dismissal is an audit row, and a job that is sent again and dies again is dead afresh.
import { and, inArray, isNotNull, sql } from "drizzle-orm";
import { Effect } from "effect";
import { audit, outbox } from "@/lib/db/schema";
import type { Editor } from "@/lib/projects/edit";
import { refused, transact, type Outcome } from "@/lib/projects/transact";
import type { Tx } from "@/lib/requests/save";
import { reviveJob } from "./outbox";

const DISMISSED = "job dismissed";
const RESTORED = "job restored";

/**
 * SQL: a dead job someone has dismissed since it died, and not brought back. The outbox's columns are written out: in a
 * select from one table Drizzle leaves the table's name off, and `id` in here would be the audit's.
 */
export const isDismissed = sql<boolean>`coalesce((
  select a.action = ${DISMISSED} from ${audit} a
  where a.action in (${DISMISSED}, ${RESTORED}) and a.after ->> 'jobId' = "outbox"."id"::text and a.at >= "outbox"."dead_at"
  order by a.id desc limit 1
), false)`;

/** The dead ones among `ids`, locked, so two admins pressing at once do it once. */
const lockDead = (tx: Tx, ids: readonly number[]) =>
  tx
    .select({ id: outbox.id, key: outbox.key, kind: outbox.kind, attempts: outbox.attempts, deadAt: outbox.deadAt, dismissed: isDismissed })
    .from(outbox)
    .where(and(inArray(outbox.id, [...ids]), isNotNull(outbox.deadAt)))
    .orderBy(outbox.id)
    .for("update");

type Input = { ids: readonly number[]; by: Editor; now?: Date };

/** Send dead jobs again on the next tick, with their tries started over. Answers how many went. */
export const sendJobsAgain = Effect.fn("sendJobsAgain")(function* ({ ids, by, now = new Date() }: Input) {
  return yield* transact(async (tx): Promise<Outcome<{ count: number }>> => {
    const jobs = ids.length ? await lockDead(tx, ids) : [];
    if (jobs.length === 0) return refused("none of them is dead");
    for (const job of jobs) {
      await reviveJob(tx, job.key, now);
      await tx.insert(audit).values({ crewId: by.id, projectId: null, action: "job sent again", before: { deadAt: job.deadAt?.toISOString() ?? null, attempts: job.attempts }, after: { jobId: job.id, key: job.key, deadAt: null, attempts: 0 }, at: now });
    }
    return { kind: "done", count: jobs.length };
  });
});

const mark = (action: typeof DISMISSED | typeof RESTORED) =>
  Effect.fnUntraced(function* ({ ids, by, now = new Date() }: Input) {
    const dismissed = action === DISMISSED;
    return yield* transact(async (tx): Promise<Outcome<{ count: number }>> => {
      const jobs = (ids.length ? await lockDead(tx, ids) : []).filter((j) => j.dismissed !== dismissed);
      if (jobs.length === 0) return refused(dismissed ? "none of them is dead and still listed" : "none of them is dismissed");
      await tx.insert(audit).values(jobs.map((j) => ({ crewId: by.id, projectId: null, action, before: { dismissed: j.dismissed }, after: { jobId: j.id, key: j.key, dismissed }, at: now })));
      return { kind: "done", count: jobs.length };
    });
  });

/** Take dead jobs off the list of what needs someone. They stay in the outbox and can still be sent again. */
export const dismissJobs = mark(DISMISSED);
/** Undo of a dismissal. */
export const restoreJobs = mark(RESTORED);
