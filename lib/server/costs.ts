// A stored project's monthly costs for the Client page. They are prices, so someone who may not see those is told only that
// there are some, which is what decides whether the client's page can be shown to them.
import { Effect } from "effect";
import { requireCrew } from "@/lib/auth/server";
import type { Costs } from "@/lib/costs/costs";
import { readCosts } from "@/lib/costs/load";
import { may } from "@/lib/crew/access";
import { Db } from "@/lib/db/db";
import { hasDatabase, run } from "./runtime";

export type ProjectCosts = { any: boolean; launchedIso: string | null; lines: Costs["lines"] | null };

export async function projectCosts(projectId: string): Promise<ProjectCosts | null> {
  const me = await requireCrew();
  if (!hasDatabase()) return null;
  const { lines, launchedIso } = await run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      return yield* use((db) => readCosts(db, projectId));
    }),
  );
  return { any: lines.length > 0, launchedIso, lines: may(me, "money") ? lines : null };
}
