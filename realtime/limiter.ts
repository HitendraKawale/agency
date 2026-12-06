// Limiter: a token bucket per key, each in its own Durable Object, after the registry's
// durable-object-rpc-rate-limit block. The Worker keys buckets by IP and by Origin, so one visitor
// can't run the form all day and a script faking our Origin still shares one bucket with the whole
// site. Unlike the Rate Limiting binding it counts exactly and allows windows past 60 s.
//
// The bucket lives in the object's SQLite and refills from the time since the last take, worked out
// on each call (bucket.ts). Each call also sets an alarm for when the bucket is full again; the alarm
// deletes the object's storage, so an IP, email or Origin seen once doesn't leave an object behind
// forever. A Durable Object runs one call at a time, so read-then-write is safe.
import * as Cloudflare from "@alchemy.run/cloudflare";
import { Clock, Effect } from "effect";
import * as Bucket from "./bucket";

export type { Rule } from "./bucket";

export default class Limiter extends Cloudflare.DurableObject<Limiter>()(
  "Limiter",
  Effect.gen(function* () {
    const state = yield* Cloudflare.DurableObjectState;

    return Effect.gen(function* () {
      const sql = state.storage.sql;
      // run on every call, not once: the alarm drops the table along with everything else
      const read = Effect.gen(function* () {
        yield* sql.exec(
          "CREATE TABLE IF NOT EXISTS bucket (id INTEGER PRIMARY KEY CHECK (id = 1), tokens REAL NOT NULL, at INTEGER NOT NULL)",
        );
        const rows = yield* (yield* sql.exec<Bucket.Bucket>("SELECT tokens, at FROM bucket WHERE id = 1")).toArray();
        return rows[0];
      });
      const write = (bucket: Bucket.Bucket, rule: Bucket.Rule) =>
        Effect.gen(function* () {
          yield* sql.exec(
            "INSERT INTO bucket (id, tokens, at) VALUES (1, ?, ?) ON CONFLICT (id) DO UPDATE SET tokens = excluded.tokens, at = excluded.at",
            bucket.tokens,
            bucket.at,
          );
          yield* state.storage.setAlarm(Bucket.fullAt(bucket, rule));
        });

      return {
        /** Spend one token under `rule`. False when the bucket is empty; nothing is spent then. */
        take: Effect.fn("Limiter.take")(function* (rule: Bucket.Rule) {
          const now = yield* Clock.currentTimeMillis;
          const result = Bucket.take(yield* read, rule, now);
          yield* write(result.bucket, rule);
          return result.allowed;
        }),

        /** Give back the token a `take` spent, when a later check refused the same request. */
        refund: Effect.fn("Limiter.refund")(function* (rule: Bucket.Rule) {
          const now = yield* Clock.currentTimeMillis;
          yield* write(Bucket.refund(yield* read, rule, now), rule);
        }),

        /** The bucket is full again: delete it, so an idle key costs nothing. */
        alarm: () => state.storage.deleteAll(),
      };
    });
  }),
) {}
