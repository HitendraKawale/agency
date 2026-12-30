// POST /api/jobs/tick: the realtime Worker's cron calls this every 15 minutes with a signature (lib/jobs/signature.ts).
// With no job due and no 09:00 come in India since the last full tick it answers `{ asleep: true }` without asking the database,
// so Neon can stay asleep (lib/jobs/sleep.ts). Otherwise it enqueues whatever is due and drains the outbox for up to 20
// seconds (lib/jobs/tick.ts), leaves its note for the next tick, then answers what it ran as JSON. A long broadcast goes on
// after the answer, for what is left of the minute. 401 for a missing, wrong or stale signature; 503 without TICK_SECRET or a database.
import { Effect } from "effect";
import { nextDue } from "@/lib/jobs/outbox";
import { verify } from "@/lib/jobs/signature";
import { needsDatabase, readRest, saveRest } from "@/lib/jobs/sleep";
import { tick } from "@/lib/jobs/tick";
import { hasDatabase, run, staySending } from "@/lib/server/runtime";

export const maxDuration = 60;
/** how much of it to use, leaving time for the email that is on its way */
const USE_MS = 45_000;

export async function POST(request: Request) {
  const secret = process.env.TICK_SECRET;
  if (!secret || !hasDatabase()) return new Response("not set up", { status: 503 });
  if (!verify(request.headers.get("x-tick-signature"), secret, Date.now())) return new Response("unauthorized", { status: 401 });

  const started = Date.now();
  if (!needsDatabase(await readRest(), started)) return Response.json({ asleep: true });
  const result = await run(
    tick(undefined, { budgetMs: 20_000 }).pipe(
      Effect.catchTag("DbError", (e) => Effect.logError("tick: database", e.cause).pipe(Effect.as(null))),
    ),
    { stay: false },
  );
  // only a tick that reached the end leaves a note; after any other the next one asks the database again
  if (result && !result.checks) {
    const nextAt = await run(nextDue().pipe(Effect.catchTag("DbError", () => Effect.succeed(undefined))), { stay: false });
    if (nextAt !== undefined) await saveRest({ ranAt: started, nextAt });
  }
  const left = USE_MS - (Date.now() - started);
  if (result && !result.checks && left > 0) staySending(left, { tick: true });
  // 503 as well when the database reads but won't be written to, with the reason in the body
  return result ? Response.json(result, { status: result.checks ? 503 : 200 }) : new Response("database error", { status: 503 });
}
