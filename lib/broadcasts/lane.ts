// Which broadcast email goes next, if any may. They wait behind every other job that is due, at most PER_DAY leave in any 24
// hours (tests to ourselves count too), and a tick sends at most PER_TICK (lib/jobs/tick.ts).
import { and, eq, gt, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { Effect } from "effect";
import { Db } from "@/lib/db/db";
import { outbox } from "@/lib/db/schema";
import { claimDue, LAST } from "@/lib/jobs/outbox";
import { PER_DAY } from "./audience";

export const TEST = "broadcast-test";
const DAY_MS = 24 * 3_600_000;

export const nextBroadcast = Effect.fnUntraced(function* (now: Date) {
  const { use } = yield* Db;
  return yield* use((db) =>
    db.transaction(async (tx) => {
      // one drainer counts at a time, so two ticks together can't go past the day's number
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('broadcast-lane'))`);
      const [other] = await tx
        .select({ id: outbox.id })
        .from(outbox)
        .where(and(ne(outbox.kind, LAST), isNull(outbox.doneAt), isNull(outbox.deadAt), lte(outbox.runAfter, now), or(isNull(outbox.lockedUntil), lte(outbox.lockedUntil, now))))
        .limit(1);
      if (other) return null;
      const used = await tx.$count(
        outbox,
        and(
          inArray(outbox.kind, [LAST, TEST]),
          or(and(gt(outbox.doneAt, new Date(now.getTime() - DAY_MS)), sql`not ${outbox.payload} ? 'skipped'`), gt(outbox.lockedUntil, now)),
        ),
      );
      return used >= PER_DAY ? null : claimDue(tx, now, eq(outbox.kind, LAST));
    }),
  );
});
