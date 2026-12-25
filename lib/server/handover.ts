// The end of a stored project for the Client page: whether there is something to hand over, the letter and the quote as they
// stand, what we delivered, and the client's referral link. There are no prices in any of it.
import { Effect } from "effect";
import { requireCrew } from "@/lib/auth/server";
import { Db } from "@/lib/db/db";
import { project } from "@/lib/db/schema";
import { isReady, type FileLink, type HandoverFacts } from "@/lib/handover/handover";
import { readFiles, readHandover, readLink } from "@/lib/handover/load";
import { istDate } from "@/lib/platform/format";
import { readProjectWork } from "@/lib/work/load";
import { eq } from "drizzle-orm";
import { hasDatabase, run } from "./runtime";

export type ProjectHandover = HandoverFacts & { files: FileLink[]; /** their referral link's id, once they have one */ link: string | null };

export async function projectHandover(projectId: string): Promise<ProjectHandover | null> {
  await requireCrew();
  if (!hasDatabase()) return null;
  const todayIso = istDate(new Date());
  return run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      return yield* use(async (db) => {
        const [[p], work, handover, files, link] = await Promise.all([
          db.select({ launchedIso: project.launchedOn }).from(project).where(eq(project.id, projectId)),
          readProjectWork(db, projectId),
          readHandover(db, projectId, todayIso),
          readFiles(db, projectId),
          readLink(db, projectId),
        ]);
        return { ready: isReady(work, p?.launchedIso ?? null, todayIso), handover, files, link: link?.id ?? null };
      });
    }),
  );
}
