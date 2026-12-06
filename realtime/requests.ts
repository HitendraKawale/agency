// Requests: every project request sent from /contact, in one Durable Object ("all") with SQLite.
// GET /requests on the Worker lists them for whoever has REQUESTS_TOKEN, and the daily digest
// (mail.ts) emails the ones not mailed yet.
//
// A request carries an idempotency key (`idem`, unique): the visit id plus a hash of the answers, so a
// double tap or a retried send saves one request, while a second, different request from the same tab
// is still saved. `mailed` is when a digest included it; until then every digest picks it up, so a day
// whose digest failed goes out with the next one.
import * as Cloudflare from "@alchemy.run/cloudflare";
import { Clock, Effect } from "effect";

export type Request = {
  name: string;
  email: string;
  company: string;
  details: string;
  /** the Concierge's lines this visitor saw, by moment */
  lines: Record<string, string>;
  origin: string;
  country: string;
};

export type Stored = Request & { id: number; at: string; mailed: string | null };

type Row = { id: number; at: number; body: string; mailed: number | null };

const stored = (r: Row): Stored => ({
  id: r.id,
  at: new Date(r.at).toISOString(),
  mailed: r.mailed === null ? null : new Date(r.mailed).toISOString(),
  ...(JSON.parse(r.body) as Request),
});

export default class Requests extends Cloudflare.DurableObject<Requests>()(
  "Requests",
  Effect.gen(function* () {
    const state = yield* Cloudflare.DurableObjectState;

    return Effect.gen(function* () {
      const sql = state.storage.sql;
      const rows = <T extends Record<string, SqlStorageValue>>(query: string, ...bindings: unknown[]) =>
        Effect.flatMap(sql.exec<T>(query, ...bindings), (cursor) => cursor.toArray());

      yield* sql.exec("CREATE TABLE IF NOT EXISTS request (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, body TEXT NOT NULL)");
      // the store predates `idem` and `mailed`: add them once, and count every older request as mailed,
      // since the digests before this one already sent them
      const columns = new Set((yield* rows<{ name: string }>("SELECT name FROM pragma_table_info('request')")).map((c) => c.name));
      if (!columns.has("idem")) yield* sql.exec("ALTER TABLE request ADD COLUMN idem TEXT");
      if (!columns.has("mailed")) {
        yield* sql.exec("ALTER TABLE request ADD COLUMN mailed INTEGER");
        yield* sql.exec("UPDATE request SET mailed = at");
      }
      yield* sql.exec("CREATE UNIQUE INDEX IF NOT EXISTS request_idem ON request (idem)");

      return {
        /** Save a request under `idem`. A second save with the same key keeps the first: `saved` is false. */
        add: Effect.fn("Requests.add")(function* (request: Request, idem: string | null) {
          const now = yield* Clock.currentTimeMillis;
          const inserted = yield* rows<{ id: number }>(
            "INSERT INTO request (at, body, idem) VALUES (?, ?, ?) ON CONFLICT (idem) DO NOTHING RETURNING id",
            now,
            JSON.stringify(request),
            idem,
          );
          if (inserted[0]) return { id: inserted[0].id, saved: true };
          const first = yield* rows<{ id: number }>("SELECT id FROM request WHERE idem = ?", idem);
          return { id: first[0]?.id ?? 0, saved: false };
        }),

        /**
         * The requests no digest has included, newest first, at most `limit` of them; `total` counts all.
         * `last` is the newest id: pass it to `markMailed` once the digest is sent.
         */
        unmailed: Effect.fn("Requests.unmailed")(function* (limit: number) {
          const shown = (yield* rows<Row>(
            "SELECT id, at, body, mailed FROM request WHERE mailed IS NULL ORDER BY id DESC LIMIT ?",
            limit,
          )).map(stored);
          const count = yield* rows<{ n: number }>("SELECT count(*) AS n FROM request WHERE mailed IS NULL");
          return { requests: shown, total: count[0]?.n ?? 0, last: shown[0]?.id ?? 0 };
        }),

        /** Mark every unmailed request up to id `last` as mailed at `at` (ms). Later ones wait for the next digest. */
        markMailed: Effect.fn("Requests.markMailed")(function* (last: number, at: number) {
          yield* sql.exec("UPDATE request SET mailed = ? WHERE mailed IS NULL AND id <= ?", at, last);
        }),

        /** The newest `limit` requests, newest first. */
        list: Effect.fn("Requests.list")(function* (limit: number) {
          return (yield* rows<Row>("SELECT id, at, body, mailed FROM request ORDER BY id DESC LIMIT ?", limit)).map(stored);
        }),
      };
    });
  }),
) {}
