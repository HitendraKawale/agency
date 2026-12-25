// A stored project's work for a crew page: phases, needs and updates (lib/work/load.ts). There are no prices in it.
import { Effect } from "effect";
import { requireCrew } from "@/lib/auth/server";
import { Db } from "@/lib/db/db";
import { readProjectWork } from "@/lib/work/load";
import type { Work } from "@/lib/work/plan";
import { hasDatabase, run } from "./runtime";

/** Null before the proposal is signed. */
export async function projectWork(projectId: string): Promise<Work | null> {
  await requireCrew();
  if (!hasDatabase()) return null;
  return run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      return yield* use((db) => readProjectWork(db, projectId));
    }),
  );
}
