// A project we paused because its client went quiet starts again as soon as they answer. One the crew paused doesn't: that
// was a decision. The two are told apart by the audit row the pause wrote (./steps.ts).
import { and, eq } from "drizzle-orm";
import type { Database } from "@/lib/db/db";
import { activity, audit, project } from "@/lib/db/schema";
import { firstName } from "@/lib/platform/format";
import { initials, type Tx } from "@/lib/requests/save";

type Project = Pick<typeof project.$inferSelect, "id" | "pausedAt" | "closedAt">;

export const PAUSED = "paused for silence";
export const CLOSED = "closed for silence";

/** The key of the email about a pause or a close of ours at `at`; null when someone in the crew did it. */
export async function silenceKey(db: Pick<Database, "select">, projectId: string, action: typeof PAUSED | typeof CLOSED, at: Date): Promise<string | null> {
  const [row] = await db.select({ after: audit.after }).from(audit).where(and(eq(audit.projectId, projectId), eq(audit.action, action), eq(audit.at, at)));
  return typeof row?.after.key === "string" ? row.after.key : null;
}

/** Whether it is paused only because its client went quiet, so they can still answer. */
export const isSilent = async (db: Pick<Database, "select">, p: Project): Promise<boolean> => p.pausedAt !== null && p.closedAt === null && (await silenceKey(db, p.id, PAUSED, p.pausedAt)) !== null;

/** After the client's answer has been written: a project that was paused for silence is open again. `p` is as it was before. */
export async function wake(tx: Tx, p: Project, contact: string, now: Date): Promise<void> {
  if (!p.pausedAt) return;
  await tx.update(project).set({ pausedAt: null }).where(eq(project.id, p.id));
  await tx.insert(activity).values({ projectId: p.id, initials: initials(contact), text: `${firstName(contact)} answered, so it's open again`, at: now });
}
