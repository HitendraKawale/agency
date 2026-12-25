// A crew member's edit to a project, as one transaction: the project's fields and its `rev`, an activity
// line, and an audit row. The edit carries the rev the person was looking at; if the project has moved on
// since (someone else changed it), nothing is written and the edit fails as StaleEdit, naming who and when,
// so the Pipeline can roll back and say "Aryan changed this 3 s ago".
import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { Effect, Schema } from "effect";
import { Db } from "@/lib/db/db";
import { acceptance, activity, audit, client, crew, message, project } from "@/lib/db/schema";
import { firstName } from "@/lib/platform/format";
import type { Tx } from "@/lib/requests/save";
import { activityText, nextState, type ProjectChange, type ProjectState } from "./change";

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
});

/** Whoever changed a project last, for an edit that missed it: the crew by their audit row, or the client by writing or signing. */
export async function lastChange(tx: Tx, projectId: string, now: Date): Promise<{ by: string | null; secondsAgo: number | null }> {
  const [byCrew, wrote, signed] = await Promise.all([
    tx.select({ name: crew.name, at: audit.at }).from(audit).innerJoin(crew, eq(crew.id, audit.crewId)).where(eq(audit.projectId, projectId)).orderBy(desc(audit.id)).limit(1),
    tx.select({ name: message.clientName, at: message.at }).from(message).where(and(eq(message.projectId, projectId), isNotNull(message.clientName))).orderBy(desc(message.id)).limit(1),
    tx.select({ name: acceptance.signerName, at: acceptance.at }).from(acceptance).where(eq(acceptance.projectId, projectId)),
  ]);
  const last = [...byCrew, ...wrote, ...signed].sort((a, b) => b.at.getTime() - a.at.getTime())[0];
  return last ? { by: last.name && firstName(last.name), secondsAgo: Math.max(0, Math.round((now.getTime() - last.at.getTime()) / 1000)) } : { by: null, secondsAgo: null };
}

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

      const before: ProjectState = { ownerId: p.ownerId, ball: p.ball, pausedAt: p.pausedAt, closedAt: p.closedAt, sharedAt: p.sharedAt };
      const after = nextState(before, change, now);
      if (!after) return { kind: "done", rev: p.rev }; // already so: nothing to write

      await tx
        .update(project)
        .set({ ...after, rev: sql`${project.rev} + 1` })
        .where(eq(project.id, projectId));
      await tx.insert(activity).values({ projectId, initials: by.initials, text: activityText(change, by, { owner: ownerName, contact: c?.contact ?? p.name }), at: now });
      await tx.insert(audit).values({ crewId: by.id, projectId, action: change.kind, before: stored(before), after: stored(after), at: now });
      return { kind: "done", rev: p.rev + 1 };
    }),
  );
  if (outcome.kind === "stale") return yield* new StaleEdit({ by: outcome.by, secondsAgo: outcome.secondsAgo });
  if (outcome.kind === "refused") return yield* new EditRefused({ reason: outcome.reason });
  return { rev: outcome.rev };
});
