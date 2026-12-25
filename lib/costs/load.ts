// Monthly costs out of Postgres. With `settled`, as the client has them (lib/projects/settled.ts).
import { and, asc, eq, isNull } from "drizzle-orm";
import type { Database } from "@/lib/db/db";
import { costLine, project } from "@/lib/db/schema";
import { readReplaced, settledRows } from "@/lib/projects/settled";
import type { Costs } from "./costs";

export async function readCosts(db: Pick<Database, "select">, projectId: string, settled?: Date): Promise<Costs> {
  const [p] = await db.select({ launchedIso: project.launchedOn }).from(project).where(eq(project.id, projectId));
  const rows = await db
    .select({ id: costLine.id, at: costLine.createdAt, endedAt: costLine.endedAt, label: costLine.label, note: costLine.note, monthlyPaise: costLine.monthlyPaise })
    .from(costLine)
    .where(and(eq(costLine.projectId, projectId), settled ? undefined : isNull(costLine.endedAt)))
    .orderBy(asc(costLine.id));
  const shown = settled ? settledRows(rows, await readReplaced(db, projectId, "monthly cost", "ended"), settled) : rows;
  return { lines: shown.map(({ id, label, note, monthlyPaise }) => ({ id, label, note, monthlyPaise })), launchedIso: p?.launchedIso ?? null };
}
