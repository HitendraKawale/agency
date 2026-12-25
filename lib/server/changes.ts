// A stored project's changes for a crew page, with what its client signed to point a new one at. Prices are taken out here
// for someone who may not see them, the ones typed in the words too.
import { Effect } from "effect";
import { requireCrew } from "@/lib/auth/server";
import type { Change, SignedLine } from "@/lib/changes/change";
import { readProjectChanges, readSignedLines } from "@/lib/changes/load";
import { may, withoutTypedAmounts } from "@/lib/crew/access";
import { Db } from "@/lib/db/db";
import { hasDatabase, run } from "./runtime";

export type ProjectChanges = { changes: Change[]; lines: SignedLine[] };

/** As someone who may not see prices sees them. */
export const unpriced = ({ changes, lines }: ProjectChanges): ProjectChanges => ({
  changes: changes.map((c) => ({ ...c, title: withoutTypedAmounts(c.title), body: withoutTypedAmounts(c.body), basis: withoutTypedAmounts(c.basis), pricePaise: null })),
  lines: lines.map((l) => ({ ...l, label: withoutTypedAmounts(l.label), basis: withoutTypedAmounts(l.basis) })),
});

/** Null before the proposal is signed. */
export async function projectChanges(projectId: string): Promise<ProjectChanges | null> {
  const me = await requireCrew();
  if (!hasDatabase()) return null;
  const found = await run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      return yield* use(async (db) => {
        const lines = (await readSignedLines(db, [projectId])).get(projectId);
        return lines ? { lines, changes: await readProjectChanges(db, projectId) } : null;
      });
    }),
  );
  if (!found || may(me, "money")) return found;
  return unpriced(found);
}
