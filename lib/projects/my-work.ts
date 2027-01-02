// One person's own work across every project, for their Inbox: what has started and isn't finished, late work first. It is
// the same rows a project's Calendar has (table `task`), read for somebody instead of for a project.
import { and, asc, eq, isNull, lte } from "drizzle-orm";
import { Effect } from "effect";
import { Db } from "@/lib/db/db";
import { project, task } from "@/lib/db/schema";
import { istDate } from "@/lib/platform/format";
import type { MyWork } from "@/lib/platform/inbox";
import { taskKey } from "./desk-load";

export const loadMyWork = Effect.fn("loadMyWork")(function* (crewId: string, now: Date) {
  const { use } = yield* Db;
  const rows = yield* use((db) =>
    db
      .select({ id: task.id, title: task.title, endIso: task.endOn, projectId: project.id, project: project.name })
      .from(task)
      .innerJoin(project, eq(project.id, task.projectId))
      .where(and(eq(task.crewId, crewId), isNull(task.doneAt), isNull(task.removedAt), lte(task.startOn, istDate(now)), isNull(project.deletedAt), isNull(project.closedAt), isNull(project.pausedAt)))
      .orderBy(asc(task.endOn), asc(task.id)),
  );
  return rows.map(({ id, ...w }): MyWork => ({ id: taskKey(id), ...w }));
});
