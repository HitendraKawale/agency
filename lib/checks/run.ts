// The measuring, on the tick before anything else (lib/jobs/tick.ts). Each check runs once a day in India, on the first
// full tick of the day, and what it found is a `check_run` row; rows older than 90 days go in the same transaction.
//
// The database is measured by a real read and a real write, because production once accepted reads and refused writes. A
// write that is refused can't be stored, so `runChecks` answers with it: the tick says it in its response and in the log,
// and the page shows the hole it leaves. Nothing here sends an email or fails the tick.
import { TransactionRollbackError, and, eq, gte, isNotNull, isNull, lt, lte, ne, notInArray, or, sql } from "drizzle-orm";
import { Effect } from "effect";
import { Db } from "@/lib/db/db";
import { checkRun, outbox } from "@/lib/db/schema";
import { isDismissed } from "@/lib/jobs/dead";
import { Mailer } from "@/lib/jobs/mail";
import { LAST } from "@/lib/jobs/outbox";
import type { Tx } from "@/lib/requests/save";
import { istDate } from "@/lib/platform/format";
import { checks, KEEP_DAYS, lasted, type Check } from "./checks";

const DB_TIMEOUT = "8 seconds";
const WORKER_TIMEOUT = 5_000;
/** A job this late means the drainer isn't keeping up: one that is due wakes the next tick (lib/jobs/sleep.ts). Broadcasts queue behind the rest on purpose. */
const LATE_MS = 20 * 60_000;
/** Kinds of job that send no email, which the email check leaves out. */
const notEmail: string[] = [];

type Found = { ok: boolean; ms: number; detail: string | null };

const lastRuns = async (db: Pick<Tx, "execute">) => {
  const { rows } = await db.execute<{ name: string; at: string | null }>(
    sql`select n.name, (select extract(epoch from max(r.at)) * 1000 from ${checkRun} r where r.name = n.name) as at from unnest(${sql.param([...checks])}::text[]) as n(name)`,
  );
  return new Map(rows.map((r) => [r.name, r.at === null ? null : Number(r.at)]));
};
/** Not yet run on this day in India. */
const isDue = (last: number | null | undefined, now: Date) => last == null || istDate(new Date(last)) !== istDate(now);

/** The realtime Worker, which /api/contact asks before saving. A GET is turned away before it charges anyone's IP: 405 when our secret is right. */
const workerAddress = () => {
  const url = process.env.NEXT_PUBLIC_REALTIME_URL?.replace(/^ws/, "http");
  const secret = process.env.CONTACT_FORWARD_SECRET;
  return url && secret ? { url, secret } : null;
};
const askWorker = ({ url, secret }: { url: string; secret: string }) =>
  Effect.promise(async (): Promise<Found> => {
    const started = performance.now();
    const took = () => Math.round(performance.now() - started);
    try {
      const res = await fetch(`${url}/admit`, { headers: { "x-forward-secret": secret }, signal: AbortSignal.timeout(WORKER_TIMEOUT) });
      return { ok: res.status === 405, ms: took(), detail: res.status === 405 ? null : res.status === 403 ? "It doesn't accept our secret" : `It answered ${res.status}` };
    } catch {
      return { ok: false, ms: took(), detail: "It didn't answer" };
    }
  });

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const SILENT = "the database doesn't answer";
const READ_ONLY = "the database answers reads but refuses writes";

/** Why a query just failed, between two runs of the checks: the same read and write, taken back so no run is stored. Null when both work. */
export const diagnose = Effect.fn("diagnose")(function* () {
  const { use } = yield* Db;
  const works = <A, E>(e: Effect.Effect<A, E>) => e.pipe(Effect.timeout(DB_TIMEOUT), Effect.match({ onFailure: () => false, onSuccess: () => true }));
  if (!(yield* works(use((db) => db.execute(sql`select 1`))))) return SILENT;
  const write = use((db) =>
    db
      .transaction(async (tx) => {
        await tx.insert(checkRun).values({ name: "database", ok: true, ms: 0 });
        tx.rollback();
      })
      .catch((e: unknown) => {
        if (!(e instanceof TransactionRollbackError)) throw e;
      }),
  );
  return (yield* works(write)) ? null : READ_ONLY;
});

export const runChecks = Effect.fn("runChecks")(function* (now: Date) {
  const { use } = yield* Db;
  const mailer = yield* Mailer;
  const unsaved = (what: string) => (e: unknown) => Effect.logError(`checks: ${what}`, e).pipe(Effect.as<{ unsaved: string | null }>({ unsaved: what }));

  return yield* Effect.gen(function* () {
    const started = performance.now();
    const last = yield* use(lastRuns).pipe(Effect.timeout(DB_TIMEOUT));
    const readMs = performance.now() - started;
    const due = (c: Check) => isDue(last.get(c), now);
    const worker = workerAddress();
    if (!checks.some((c) => due(c) && (c !== "worker" || worker))) return { unsaved: null };

    const [jobs, email, answered] = yield* Effect.all(
      [
        use(async (db): Promise<Found> => {
          const at = performance.now();
          const [row] = await db
            .select({ n: sql<number>`count(*)::int`, oldest: sql<number | null>`(extract(epoch from min(${outbox.runAfter})) * 1000)::float8` })
            .from(outbox)
            .where(and(ne(outbox.kind, LAST), isNull(outbox.doneAt), isNull(outbox.deadAt), or(isNull(outbox.lockedUntil), lte(outbox.lockedUntil, now)), lt(outbox.runAfter, new Date(now.getTime() - LATE_MS))));
          const late = row?.oldest == null ? null : lasted(new Date(row.oldest).toISOString(), now.toISOString());
          return { ok: late === null, ms: Math.round(performance.now() - at), detail: late === null ? null : `${plural(row?.n ?? 1, "job is", "jobs are")} overdue, the oldest by ${late}` };
        }),
        use(async (db): Promise<Found> => {
          const at = performance.now();
          const [row] = await db
            .select({ n: sql<number>`count(*)::int` })
            .from(outbox)
            .where(and(isNotNull(outbox.deadAt), gte(outbox.deadAt, new Date(now.getTime() - 86_400_000)), notInArray(outbox.kind, notEmail), sql`not ${isDismissed}`));
          const n = row?.n ?? 0;
          const detail = !mailer.configured ? "There is no key to send email with" : n > 0 ? `${plural(n, "email", "emails")} gave up in the last day` : null;
          return { ok: detail === null, ms: Math.round(performance.now() - at), detail };
        }),
        worker && due("worker") ? askWorker(worker) : Effect.succeed(null),
      ],
      { concurrency: "unbounded" },
    ).pipe(Effect.timeout(DB_TIMEOUT));

    return yield* use((db) =>
      db.transaction(async (tx) => {
        // two ticks at once: the second finds the first one's rows
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext('checks'))`);
        const seen = await lastRuns(tx);
        const store = (name: Check, found: Found) => tx.insert(checkRun).values({ name, ...found, at: now }).returning({ id: checkRun.id });
        if (isDue(seen.get("database"), now)) {
          const at = performance.now();
          const [row] = await store("database", { ok: true, ms: 0, detail: null });
          if (row) await tx.update(checkRun).set({ ms: Math.round(readMs + performance.now() - at) }).where(eq(checkRun.id, row.id));
        }
        for (const [name, found] of [["outbox", jobs], ["email", email], ["worker", answered]] as const) if (found && isDue(seen.get(name), now)) await store(name, found);
        await tx.delete(checkRun).where(lt(checkRun.at, new Date(now.getTime() - KEEP_DAYS * 86_400_000)));
        return { unsaved: null };
      }),
    ).pipe(Effect.timeout(DB_TIMEOUT), Effect.catch(unsaved(READ_ONLY)));
  }).pipe(Effect.catch(unsaved(SILENT)));
});
