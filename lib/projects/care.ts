// A closed project whose site was launched or handed over is one we still look after: its client can write to us and say what
// is broken, as the contract promises. One that was closed before there was anything to look after can't be written on.
import { and, eq, isNotNull } from "drizzle-orm";
import type { Database } from "@/lib/db/db";
import { handover, project } from "@/lib/db/schema";

type Project = Pick<typeof project.$inferSelect, "id" | "closedAt" | "deletedAt" | "launchedOn">;

export async function inCare(db: Pick<Database, "select">, p: Project): Promise<boolean> {
  if (!p.closedAt || p.deletedAt) return false;
  if (p.launchedOn) return true;
  return (await db.select({ id: handover.projectId }).from(handover).where(and(eq(handover.projectId, p.id), isNotNull(handover.sentAt)))).length > 0;
}
