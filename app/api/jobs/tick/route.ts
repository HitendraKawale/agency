// POST /api/jobs/tick: the realtime Worker's minute cron calls this with a signature (lib/jobs/signature.ts).
// It enqueues whatever is due and drains the outbox for up to 20 seconds (lib/jobs/tick.ts), then answers
// what it ran as JSON. 401 for a missing, wrong or stale signature; 503 without TICK_SECRET or a database.
import { Effect } from "effect";
import { verify } from "@/lib/jobs/signature";
import { tick } from "@/lib/jobs/tick";
import { hasDatabase, run } from "@/lib/server/runtime";

export const maxDuration = 60;

export async function POST(request: Request) {
  const secret = process.env.TICK_SECRET;
  if (!secret || !hasDatabase()) return new Response("not set up", { status: 503 });
  if (!verify(request.headers.get("x-tick-signature"), secret, Date.now())) return new Response("unauthorized", { status: 401 });

  const result = await run(
    tick(undefined, { budgetMs: 20_000 }).pipe(
      Effect.catchTag("DbError", (e) => Effect.logError("tick: database", e.cause).pipe(Effect.as(null))),
    ),
  );
  // 503 as well when the database reads but won't be written to, with the reason in the body
  return result ? Response.json(result, { status: result.checks ? 503 : 200 }) : new Response("database error", { status: 503 });
}
