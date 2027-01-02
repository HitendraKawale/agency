// A crew member's edit to a project, as one transaction: the project's fields and its `rev`, an activity
// line, and an audit row. The edit carries the rev the person was looking at; if the project has moved on
// since (someone else changed it), nothing is written and the edit fails as StaleEdit, naming who and when,
// so the Pipeline can roll back and say "Aryan changed this 3 s ago".
import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { Effect, Schema } from "effect";
import { Db } from "@/lib/db/db";
import { acceptance, activity, audit, change as changes, client, crew, handover, invoice, message, needReceived, phaseProgress, project } from "@/lib/db/schema";
import { wasHandedOver } from "@/lib/handover/load";
import { firstName } from "@/lib/platform/format";
import type { Tx } from "@/lib/requests/save";
import { activityText, changeRefused, nextState, waitingAfter, type ProjectChange, type ProjectState } from "./change";

export class StaleEdit extends Schema.TaggedError<StaleEdit>()("StaleEdit", {
  /** who made the change this edit missed, when the audit says */
  by: Schema.NullOr(Schema.String),
  secondsAgo: Schema.NullOr(Schema.Number),
}) {}

export class EditRefused extends Schema.TaggedError<EditRefused>()("EditRefused", {
  reason: Schema.String,
}) {}

export type Editor = { id: string; name: string; initials: string };

type Outcome =
  | { kind: "done"; rev: number }
  | { kind: "stale"; by: string | null; secondsAgo: number | null }
  | { kind: "refused"; reason: string };

const stored = (s: ProjectState) => ({
  ownerId: s.ownerId,
  ball: s.ball,
  pausedAt: s.pausedAt?.toISOString() ?? null,
  closedAt: s.closedAt?.toISOString() ?? null,
  sharedAt: s.sharedAt?.toISOString() ?? null,
  heldAt: s.heldAt?.toISOString() ?? null,
  deletedAt: s.deletedAt?.toISOString() ?? null,
  urgency: s.urgency,
});

/** Whoever changed a project last, for an edit that missed it: the crew by their audit row, or the client by writing, signing, approving a phase, sending something, or answering a change or about a quote. */
export async function lastChange(tx: Tx, projectId: string, now: Date): Promise<{ by: string | null; secondsAgo: number | null }> {
  const [byCrew, wrote, signed, approved, gave, answered, quoted] = await Promise.all([
    tx.select({ name: crew.name, at: audit.at }).from(audit).innerJoin(crew, eq(crew.id, audit.crewId)).where(eq(audit.projectId, projectId)).orderBy(desc(audit.id)).limit(1),
    tx.select({ name: message.clientName, at: message.at }).from(message).where(and(eq(message.projectId, projectId), isNotNull(message.clientName))).orderBy(desc(message.id)).limit(1),
    tx.select({ name: acceptance.signerName, at: acceptance.at }).from(acceptance).where(eq(acceptance.projectId, projectId)),
    tx.select({ name: phaseProgress.approvedBy, at: phaseProgress.approvedAt }).from(phaseProgress).where(and(eq(phaseProgress.projectId, projectId), isNotNull(phaseProgress.approvedAt), isNull(phaseProgress.approvedCrew))),
    tx.select({ name: client.contactName, at: needReceived.at }).from(needReceived).innerJoin(project, eq(project.id, needReceived.projectId)).innerJoin(client, eq(client.id, project.clientId)).where(and(eq(needReceived.projectId, projectId), isNull(needReceived.crewId))),
    tx.select({ name: changes.answeredBy, at: changes.answeredAt }).from(changes).where(and(eq(changes.projectId, projectId), isNotNull(changes.answeredAt))),
    // a no is an empty quote, with when they said it
    tx.select({ name: client.contactName, at: sql<Date | null>`coalesce(${handover.quoteApprovedAt}, case when ${handover.quote} = '' then ${handover.quoteAskedAt} end)`.mapWith(handover.quoteApprovedAt) }).from(handover).innerJoin(project, eq(project.id, handover.projectId)).innerJoin(client, eq(client.id, project.clientId)).where(eq(handover.projectId, projectId)),
  ]);
  const approvals = [...approved, ...answered, ...quoted].flatMap(({ name, at }) => (at ? [{ name, at }] : []));
  const last = [...byCrew, ...wrote, ...signed, ...approvals, ...gave].sort((a, b) => b.at.getTime() - a.at.getTime())[0];
  return last ? { by: last.name && firstName(last.name), secondsAgo: Math.max(0, Math.round((now.getTime() - last.at.getTime()) / 1000)) } : { by: null, secondsAgo: null };
}

export const ISSUED = "It has an invoice we issued, so it can be closed but not deleted.";
export const hasIssued = async (tx: Tx, projectId: string) => (await tx.select({ id: invoice.id }).from(invoice).where(and(eq(invoice.projectId, projectId), isNotNull(invoice.issuedAt))).limit(1)).length > 0;

/** Apply `change` to project `projectId` as `by`, if the project is still at `rev`. Returns the new rev. */
export const editProject = Effect.fn("editProject")(function* (input: { projectId: string; rev: number; change: ProjectChange; by: Editor; now?: Date }) {
  const { projectId, rev, change, by } = input;
  const now = input.now ?? new Date();
  const { use } = yield* Db;
  const outcome = yield* use((db) =>
    db.transaction(async (tx): Promise<Outcome> => {
      const [p] = await tx.select().from(project).where(eq(project.id, projectId)).for("update");
      if (!p) return { kind: "refused", reason: `no project ${projectId}` };
      if (p.rev !== rev) return { kind: "stale", ...(await lastChange(tx, projectId, now)) };

      let ownerName: string | undefined;
      if (change.kind === "owner" && change.ownerId !== null) {
        const [o] = await tx.select({ name: crew.name }).from(crew).where(and(eq(crew.id, change.ownerId), isNull(crew.removedAt)));
        if (!o) return { kind: "refused", reason: `no crew member ${change.ownerId}` };
        ownerName = o.name;
      }

      const [c] = await tx.select({ contact: client.contactName, email: client.contactEmail }).from(client).where(eq(client.id, p.clientId));
      // a shared project lets its client's contact sign in, so there has to be an address to sign in with
      if (change.kind === "share" && !c?.email) return { kind: "refused", reason: `${p.clientId} has no contact email to share with` };

      const before: ProjectState = { ownerId: p.ownerId, ball: p.ball, pausedAt: p.pausedAt, closedAt: p.closedAt, sharedAt: p.sharedAt, heldAt: p.heldAt, deletedAt: p.deletedAt, urgency: p.urgency };
      const no = changeRefused(before, change);
      if (no) return { kind: "refused", reason: no };
      // an invoice's number can't be taken back, so neither can the project it was for
      if (change.kind === "delete" && (await hasIssued(tx, projectId))) return { kind: "refused", reason: ISSUED };
      const after = nextState(before, change, now);
      if (!after) return { kind: "done", rev: p.rev }; // already so: nothing to write

      await tx
        .update(project)
        .set({ ...after, waitingSince: waitingAfter(p, after, change, now), rev: sql`${project.rev} + 1` })
        .where(eq(project.id, projectId));
      const done = change.kind === "close" && (await wasHandedOver(tx, projectId));
      await tx.insert(activity).values({ projectId, initials: by.initials, text: activityText(change, by, { owner: ownerName, contact: c?.contact ?? p.name, done }), at: now });
      await tx.insert(audit).values({ crewId: by.id, projectId, action: change.kind, before: stored(before), after: stored(after), at: now });
      return { kind: "done", rev: p.rev + 1 };
    }),
  );
  if (outcome.kind === "stale") return yield* new StaleEdit({ by: outcome.by, secondsAgo: outcome.secondsAgo });
  if (outcome.kind === "refused") return yield* new EditRefused({ reason: outcome.reason });
  return { rev: outcome.rev };
});
