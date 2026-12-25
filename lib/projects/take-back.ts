// Undo, for an answer of ours (a reply, a proposal or the price of a change) whose email hasn't gone. The answer's audit row
// has what it set on the project and what was there before, so each field goes back on its own: if someone gave the project to
// Mayank in those 10 seconds, it stays with Mayank, and the rest is still undone.
import { and, asc, eq, gt, inArray, isNotNull, isNull } from "drizzle-orm";
import { audit, change, message, type project, proposalVersion } from "@/lib/db/schema";
import type { Tx } from "@/lib/requests/save";

type Project = typeof project.$inferSelect;
type Fields = Pick<Project, "ownerId" | "ball" | "waitingSince" | "valuePaise" | "dueOn" | "sharedAt">;
type Answer = { action: "reply"; messageId: number } | { action: "send proposal"; versionId: number } | { action: "send change"; changeId: number };
type Row = typeof audit.$inferSelect;

/** The fields an answer can set, as its audit row stores them. */
export const projectState = (p: Fields) => ({ ownerId: p.ownerId, ball: p.ball, waitingSince: p.waitingSince?.toISOString() ?? null, valuePaise: p.valuePaise, dueOn: p.dueOn, sharedAt: p.sharedAt?.toISOString() ?? null });

/** Our answers on project `id` written after the audit row `rowId` that haven't been taken back, oldest first. */
async function standing(tx: Tx, id: string, rowId: number): Promise<Row[]> {
  const rows = await tx.select().from(audit).where(and(eq(audit.projectId, id), inArray(audit.action, ["reply", "send proposal", "send change"]), gt(audit.id, rowId))).orderBy(asc(audit.id));
  if (rows.length === 0) return [];
  const replies = await tx.select({ id: message.id }).from(message).where(and(eq(message.projectId, id), isNotNull(message.crewId)));
  const versions = await tx.select({ id: proposalVersion.id }).from(proposalVersion).where(eq(proposalVersion.projectId, id));
  const prices = await tx.select({ id: change.id, at: change.pricedAt }).from(change).where(and(eq(change.projectId, id), isNull(change.withdrawnAt)));
  return rows.filter(({ action, after, at }) => {
    if (action === "reply") return replies.some((r) => r.id === after.messageId);
    if (action === "send proposal") return versions.some((v) => v.id === after.versionId);
    // one taken back and sent again has a row for each time
    return prices.some((c) => c.id === after.changeId && c.at?.getTime() === at.getTime());
  });
}

/**
 * What project `p` goes back to once the answer written at `at` has been taken back. A field someone has changed since
 * stays as they left it. So does one that a later answer of ours, which still stands, has set: that answer's audit row is
 * given what this one would have put back, so undoing it as well ends where the first began.
 */
export async function takenBack(tx: Tx, p: Project, answer: Answer, at: Date): Promise<Fields> {
  const rows = await tx.select().from(audit).where(and(eq(audit.projectId, p.id), eq(audit.action, answer.action), eq(audit.at, at)));
  const row = rows.find(({ after }) => (answer.action === "reply" ? after.messageId === answer.messageId : answer.action === "send proposal" ? after.versionId === answer.versionId : after.changeId === answer.changeId));
  const { before: was, after: set }: Pick<Row, "before" | "after"> = row ?? { before: {}, after: {} };
  const later = row ? await standing(tx, p.id, row.id) : [];
  const now = projectState(p);
  const nextToSet = (field: string) => later.find((l) => field in l.before);

  for (const l of later) {
    // whose move it is and since when were set together, so they are handed on together
    const sameMove = l.before.ball === set.ball && l.before.waitingSince === set.waitingSince;
    const same = (field: string) => (field === "ball" || field === "waitingSince" ? sameMove : l.before[field] === set[field]);
    const handed = Object.entries(was).filter(([field]) => nextToSet(field) === l && same(field));
    if (handed.length) await tx.update(audit).set({ before: { ...l.before, ...Object.fromEntries(handed) } }).where(eq(audit.id, l.id));
  }

  /** the answer set it, and nobody has changed it since */
  const ours = (field: keyof Fields) => field in was && set[field] === now[field] && !nextToSet(field);
  const ball = ours("ball") ? (was.ball === "client" ? "client" : "us") : p.ball;
  // the client's clock goes on from where it was, unless something else has set it
  const since = ours("waitingSince") && typeof was.waitingSince === "string" ? new Date(was.waitingSince) : p.waitingSince;
  return {
    ownerId: ours("ownerId") ? (typeof was.ownerId === "string" ? was.ownerId : null) : p.ownerId,
    ball,
    waitingSince: ball === "client" ? (since ?? at) : null,
    valuePaise: ours("valuePaise") ? (typeof was.valuePaise === "number" ? was.valuePaise : null) : p.valuePaise,
    dueOn: ours("dueOn") && typeof was.dueOn === "string" ? was.dueOn : p.dueOn,
    sharedAt: ours("sharedAt") ? (typeof was.sharedAt === "string" ? new Date(was.sharedAt) : null) : p.sharedAt,
  };
}
