// Reading changes out of Postgres, for /admin, the Inbox and /c. The client's are read with `settled`: a price that can still
// be taken back isn't there yet, and neither is any draft.
import { and, asc, desc, eq, inArray, isNotNull, isNull, lte, or } from "drizzle-orm";
import type { Database } from "@/lib/db/db";
import { acceptance, change, crew, outbox, proposalVersion } from "@/lib/db/schema";
import { UNDO_MS } from "@/lib/jobs/outbox";
import { istDate } from "@/lib/platform/format";
import type { Mailed } from "@/lib/work/plan";
import { signedLines, type Change, type ChangeState, type SignedLine } from "./change";

type Reader = Pick<Database, "select">;
type Row = typeof change.$inferSelect;

/** The outbox key of the email with its price. */
export const changeKey = (changeId: number) => `change:${changeId}`;
/** And of the one that says it can be tried. Saying it again is another email. */
export const readyKey = (changeId: number, at: Date) => `ready:${changeId}:${at.getTime()}`;

export function stateOf(c: Pick<Row, "pricedAt" | "answer" | "doneAt" | "withdrawnAt">): ChangeState {
  if (!c.pricedAt) return "draft";
  if (c.withdrawnAt) return "withdrawn";
  if (c.answer === "declined") return "declined";
  if (c.answer === "accepted") return c.doneAt ? "done" : "accepted";
  return "sent";
}

/** Withdrawn while it could still be taken back, so the client never saw it. */
const neverSeen = (r: Row) => r.pricedAt !== null && r.withdrawnAt !== null && r.withdrawnAt.getTime() - r.pricedAt.getTime() < UNDO_MS;

/** Each project's changes, newest first. `settled` leaves out drafts, whatever was sent or marked done after it, and what the client never saw. */
export async function readChanges(db: Reader, projectIds: string[], settled?: Date): Promise<Map<string, Change[]>> {
  if (projectIds.length === 0) return new Map();
  const sent = settled && and(isNotNull(change.pricedAt), lte(change.pricedAt, settled));
  const found = await db.select().from(change).where(and(inArray(change.projectId, projectIds), sent)).orderBy(desc(change.id));
  const rows = settled ? found.filter((r) => !neverSeen(r)) : found;
  if (rows.length === 0) return new Map();
  const people = await db.select({ id: crew.id, name: crew.name, initials: crew.initials }).from(crew);
  const jobs = await db.select({ key: outbox.key, doneAt: outbox.doneAt, deadAt: outbox.deadAt }).from(outbox).where(inArray(outbox.key, rows.flatMap((r) => [changeKey(r.id), ...(r.readyAt ? [readyKey(r.id, r.readyAt)] : [])])));
  const mailed = (key: string): Mailed => {
    const job = jobs.find((j) => j.key === key);
    return job ? (job.deadAt ? "failed" : job.doneAt ? "sent" : "sending") : null;
  };
  const all = rows.map((r): [string, Change] => {
    // their own yes is theirs at once; ours can still be taken back
    const doneAt = r.doneAt && !r.doneBy && settled && r.doneAt > settled ? null : r.doneAt;
    const who = people.find((p) => p.id === (r.pricedBy ?? r.createdBy));
    return [
      r.projectId,
      {
        id: r.id,
        messageId: r.messageId,
        title: r.title,
        body: r.body,
        basis: r.basis,
        pricePaise: r.pricePaise,
        days: r.days,
        rev: r.rev,
        state: stateOf({ ...r, doneAt }),
        by: { name: who?.name ?? "", initials: who?.initials ?? "" },
        sentAtIso: r.pricedAt?.toISOString() ?? null,
        sentIso: r.pricedAt && istDate(r.pricedAt),
        answered: r.answeredAt && r.answeredBy ? { by: r.answeredBy, atIso: r.answeredAt.toISOString(), dayIso: istDate(r.answeredAt) } : null,
        ready: r.readyAt && !(settled && r.readyAt > settled) ? { atIso: r.readyAt.toISOString(), crewId: r.readyBy, mailed: mailed(readyKey(r.id, r.readyAt)) } : null,
        doneIso: doneAt && istDate(doneAt),
        doneAtIso: doneAt?.toISOString() ?? null,
        doneBy: doneAt && r.doneBy,
        mailed: mailed(changeKey(r.id)),
      },
    ];
  });
  return new Map(projectIds.map((id) => [id, all.flatMap(([of, c]) => (of === id ? [c] : []))]));
}

export const readProjectChanges = async (db: Reader, projectId: string, settled?: Date): Promise<Change[]> => (await readChanges(db, [projectId], settled)).get(projectId) ?? [];

/** The lines each project's client signed, which a change or a fix has to point at. A project that isn't signed isn't there. */
export async function readSignedLines(db: Reader, projectIds: string[]): Promise<Map<string, SignedLine[]>> {
  if (projectIds.length === 0) return new Map();
  const rows = await db.select({ id: acceptance.projectId, version: proposalVersion.version, content: proposalVersion.content }).from(acceptance).innerJoin(proposalVersion, eq(proposalVersion.id, acceptance.versionId)).where(inArray(acceptance.projectId, projectIds));
  return new Map(rows.map((r) => [r.id, signedLines(r.version, r.content)]));
}

/** Whether the client still has a price to answer on this project, or something we built for one to try. */
export async function awaitsAnswer(db: Reader, projectId: string): Promise<boolean> {
  const [open] = await db.select({ id: change.id }).from(change).where(and(eq(change.projectId, projectId), isNull(change.withdrawnAt), or(and(isNotNull(change.pricedAt), isNull(change.answer)), and(isNotNull(change.readyAt), isNull(change.doneAt))))).limit(1);
  return open !== undefined;
}

/** What each project's client accepted, for its invoices, in the order they did. */
export async function readAccepted(db: Reader, projectId?: string) {
  const rows = await db
    .select({ projectId: change.projectId, id: change.id, title: change.title, basis: change.basis, pricePaise: change.pricePaise, answeredBy: change.answeredBy, answeredAt: change.answeredAt })
    .from(change)
    .where(and(eq(change.answer, "accepted"), isNull(change.withdrawnAt), projectId === undefined ? undefined : eq(change.projectId, projectId)))
    .orderBy(asc(change.answeredAt), asc(change.id));
  return rows.flatMap(({ answeredAt, answeredBy, ...c }) => (answeredAt && answeredBy ? [{ ...c, answeredBy, answeredIso: istDate(answeredAt) }] : []));
}
