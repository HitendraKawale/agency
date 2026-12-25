// The projects whose client has the next move, with how long they have had it and what comes next. The tick, the emails, the
// nudge and the Pipeline all read this, so they can't disagree about which projects count.
import { and, eq, exists, inArray, isNotNull, isNull, notInArray, or, sql } from "drizzle-orm";
import { readOn } from "@/lib/automations";
import type { Database } from "@/lib/db/db";
import { audit, client, outbox, project, proposalVersion, request } from "@/lib/db/schema";
import { daysBetween, istDate } from "@/lib/platform/format";
import { nextStep, type Quiet } from "./clock";
import { PAUSED } from "./wake";

type Reader = Pick<Database, "select">;

/** A nudge's outbox key: one a day for each project. */
export const nudgeKey = (projectId: string, todayIso: string) => `nudge:${projectId}:${todayIso}`;

export type QuietProject = Quiet & { projectId: string; sinceIso: string; shared: boolean };

/**
 * Every project that waits on its client and has started to: shared with them or with a proposal out, and with an address to
 * write to. Closed and spam ones aren't here, nor are the ones the crew paused; one we paused for silence is.
 */
export async function readQuiet(db: Reader, todayIso: string, ids?: string[]): Promise<QuietProject[]> {
  if (ids?.length === 0) return [];
  const rows = await db
    .select({ id: project.id, since: project.waitingSince, heldAt: project.heldAt, pausedAt: project.pausedAt, sharedAt: project.sharedAt })
    .from(project)
    .innerJoin(client, eq(client.id, project.clientId))
    .where(
      and(
        eq(project.ball, "client"),
        isNotNull(project.waitingSince),
        isNull(project.closedAt),
        isNotNull(client.contactEmail),
        or(isNotNull(project.sharedAt), exists(db.select({ id: proposalVersion.id }).from(proposalVersion).where(eq(proposalVersion.projectId, project.id)))),
        notInArray(project.id, db.select({ id: request.projectId }).from(request).where(isNotNull(request.spamAt))),
        ids && inArray(project.id, ids),
      ),
    );
  if (rows.length === 0) return [];
  const mine = rows.map((r) => r.id);
  const on = await readOn(db, "chase");
  const pauses = await db.select({ projectId: audit.projectId, at: audit.at, after: audit.after }).from(audit).where(and(inArray(audit.projectId, mine), eq(audit.action, PAUSED)));
  const releases = await db.select({ projectId: audit.projectId, at: audit.at, before: audit.before }).from(audit).where(and(inArray(audit.projectId, mine), eq(audit.action, "release")));
  const jobs = await db
    .select({ projectId: sql<string>`${outbox.payload}->>'projectId'`, kind: outbox.kind, key: outbox.key, doneAt: outbox.doneAt, deadAt: outbox.deadAt })
    .from(outbox)
    .where(and(inArray(outbox.kind, ["chase", "nudge"]), inArray(sql`${outbox.payload}->>'projectId'`, mine)));

  return rows.flatMap(({ id, since, heldAt, pausedAt, sharedAt }): QuietProject[] => {
    if (!since) return [];
    const pause = pauses.find((a) => a.projectId === id && a.at.getTime() === pausedAt?.getTime());
    const key = pause?.after.key;
    if (pausedAt && typeof key !== "string") return [];
    const silence = pausedAt && typeof key === "string" ? { at: pausedAt, key } : null;
    const holds = releases.flatMap(({ projectId, at, before }) => (projectId === id && typeof before.heldAt === "string" ? [{ from: new Date(before.heldAt), to: at }] : []));
    const until = heldAt ? istDate(heldAt) : todayIso;
    return [
      {
        projectId: id,
        sinceIso: istDate(since),
        shared: sharedAt !== null,
        days: Math.max(0, daysBetween(istDate(since), until)),
        held: heldAt !== null,
        // one that didn't go can be pressed again
        nudged: jobs.some((j) => j.key === nudgeKey(id, todayIso) && !j.deadAt),
        next: on && !heldAt ? nextStep({ projectId: id, since, silence, sent: jobs.filter((j) => j.projectId === id && j.kind === "chase"), holds }, on.at) : null,
      },
    ];
  });
}
