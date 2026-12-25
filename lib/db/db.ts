// The database as an Effect service: one `pg` pool on DATABASE_URL (Neon's pooled URL on Vercel, the Docker
// Postgres locally, a fresh database per test run), Drizzle on top. Code that needs the database asks for
// `Db` and runs queries through `use`, which turns a thrown error into a DbError.
import { attachDatabasePool } from "@vercel/functions";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Config, Context, Effect, Layer, Schema } from "effect";
import { Pool } from "pg";
import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;

/**
 * `url` with sslmode=require (Neon's) spelled verify-full. pg already treats require as verify-full and
 * warns about it on every new pool, which Vercel logs as an error; this is the same behaviour, said plainly.
 */
export function pgUrl(url: string): string {
  const u = new URL(url);
  const mode = u.searchParams.get("sslmode");
  if (mode === "require" || mode === "prefer" || mode === "verify-ca") u.searchParams.set("sslmode", "verify-full");
  return u.toString();
}

export class DbError extends Schema.TaggedError<DbError>()("DbError", {
  cause: Schema.Defect(),
}) {}

export class Db extends Context.Service<
  Db,
  {
    readonly drizzle: Database;
    /** Run `f` against the database; whatever it throws fails as a DbError. */
    readonly use: <A>(f: (db: Database) => Promise<A>) => Effect.Effect<A, DbError>;
  }
>()("blank/db/Db") {
  /** A pool on `url`, ended when the layer is released. */
  static readonly fromUrl = (url: string) =>
    Layer.effect(
      Db,
      Effect.gen(function* () {
        const pool = yield* Effect.acquireRelease(
          // Fluid Compute keeps an instance between requests; short idle times let it suspend cleanly
          // and a database that doesn't answer is an error after 10 seconds, not a page that never loads. There is no such limit on
          // a query: pg would put the connection back in the pool with its transaction still open
          Effect.sync(() => new Pool({ connectionString: pgUrl(url), max: 5, idleTimeoutMillis: 5_000, connectionTimeoutMillis: 10_000 })),
          (pool) => Effect.promise(() => pool.end()),
        );
        attachDatabasePool(pool);
        const db = drizzle(pool, { schema, casing: "snake_case" });
        return Db.of({
          drizzle: db,
          use: (f) => Effect.tryPromise({ try: () => f(db), catch: (cause) => new DbError({ cause }) }),
        });
      }),
    );

  static readonly layer = Layer.unwrap(
    Effect.gen(function* () {
      return Db.fromUrl(yield* Config.String("DATABASE_URL"));
    }),
  );
}
