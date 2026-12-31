import { Effect } from "effect";
import type { Viewer } from "@/lib/auth/server";
import { Db } from "@/lib/db/db";
import { meOf, type Me } from "@/lib/people/person";
import { hasDatabase, run } from "./runtime";

type Outside = Extract<Viewer, { kind: "client" }>;

/** The signed-in client or referrer as their card shows them. Null without a database (the fixtures have no cards). */
export async function meFor(viewer: Outside): Promise<Me | null> {
  if (!hasDatabase()) return null;
  return run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      return yield* use((db) => meOf(db, viewer));
    }).pipe(Effect.catchTag("DbError", () => Effect.succeed(null))),
  );
}
