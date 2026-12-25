// Undo, for an answer of ours (a reply or a proposal) whose email hasn't gone. The answer's audit row has what it
// set on the project and what was there before, so each field goes back on its own: if someone gave the project to
// Mayank in those 10 seconds, it stays with Mayank, and the rest is still undone.
import { and, eq, gte, isNotNull, sql } from "drizzle-orm";
import { audit, message, type project, proposalVersion } from "@/lib/db/schema";
import type { Tx } from "@/lib/requests/save";

type Project = typeof project.$inferSelect;
type Fields = Pick<Project, "ownerId" | "ball" | "valuePaise" | "dueOn" | "sharedAt">;

/** The fields an answer can set, as its audit row stores them. */
export const projectState = (p: Fields) => ({ ownerId: p.ownerId, ball: p.ball, valuePaise: p.valuePaise, dueOn: p.dueOn, sharedAt: p.sharedAt?.toISOString() ?? null });

/**
 * What project `p` goes back to once the answer written at `at` has been deleted. A field someone has changed since
 * stays as they left it. The owner and whose move it is also stay when a later answer of ours still stands, since
 * that one is waiting on the client too.
 */
export async function takenBack(tx: Tx, p: Project, answer: { action: "reply"; messageId: number } | { action: "send proposal"; versionId: number }, at: Date): Promise<Fields> {
  const isIt = answer.action === "reply" ? sql`${audit.after}->>'messageId' = ${String(answer.messageId)}` : sql`${audit.after}->>'versionId' = ${String(answer.versionId)}`;
  const [row] = await tx.select({ before: audit.before, after: audit.after }).from(audit).where(and(eq(audit.projectId, p.id), eq(audit.action, answer.action), isIt));
  const [reply] = await tx.select({ id: message.id }).from(message).where(and(eq(message.projectId, p.id), isNotNull(message.crewId), gte(message.at, at))).limit(1);
  const [version] = await tx.select({ id: proposalVersion.id }).from(proposalVersion).where(and(eq(proposalVersion.projectId, p.id), gte(proposalVersion.sentAt, at))).limit(1);
  const stands = Boolean(reply ?? version);

  const { before: was, after: set } = row ?? { before: {}, after: {} };
  const now = projectState(p);
  /** the answer set it, and nobody has changed it since */
  const ours = (field: keyof Fields) => field in was && set[field] === now[field];
  return {
    ownerId: ours("ownerId") && !stands ? (typeof was.ownerId === "string" ? was.ownerId : null) : p.ownerId,
    ball: ours("ball") && !stands ? (was.ball === "client" ? "client" : "us") : p.ball,
    valuePaise: ours("valuePaise") ? (typeof was.valuePaise === "number" ? was.valuePaise : null) : p.valuePaise,
    dueOn: ours("dueOn") && typeof was.dueOn === "string" ? was.dueOn : p.dueOn,
    sharedAt: ours("sharedAt") ? (typeof was.sharedAt === "string" ? new Date(was.sharedAt) : null) : p.sharedAt,
  };
}
