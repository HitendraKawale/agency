// Taking the steps of the clock (./clock.ts), from the minute tick: a warning is an email, and pausing and closing write the
// project and email it in the same transaction. At most one step a project a day, because each waits for the last one's email
// and then for a day or more. Nothing is ever deleted.
import { asc, and, eq, isNotNull, isNull } from "drizzle-orm";
import { Effect } from "effect";
import { readOn } from "@/lib/automations";
import { Db } from "@/lib/db/db";
import { activity, audit, client, crew, project } from "@/lib/db/schema";
import { isDaytime } from "@/lib/jobs/hours";
import { enqueue } from "@/lib/jobs/outbox";
import { firstName, istDate } from "@/lib/platform/format";
import { lockProject, refused, transact, type Outcome } from "@/lib/projects/transact";
import type { Tx } from "@/lib/requests/save";
import type { Next } from "./clock";
import { readQuiet, type QuietProject } from "./load";
import { CLOSED, PAUSED } from "./wake";

/** The avatar's letters on what no one person did. */
const US = "BI";

const isDue = (q: QuietProject | undefined, todayIso: string): q is QuietProject & { next: Next } => q?.next?.state === "ahead" && q.next.onIso <= todayIso;

/** An audit row has to name someone: whoever switched it on, whose decision this is. */
async function whoDecided(tx: Tx): Promise<string | null> {
  const on = await readOn(tx, "chase");
  if (on?.by) return on.by;
  const [admin] = await tx.select({ id: crew.id }).from(crew).where(and(eq(crew.role, "admin"), isNull(crew.removedAt), isNotNull(crew.email))).orderBy(asc(crew.id)).limit(1);
  return admin?.id ?? null;
}

const takeStep = Effect.fn("takeStep")(function* (projectId: string, now: Date) {
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const p = await lockProject(tx, projectId);
    if (!p) return refused(`no project ${projectId}`);
    // again under the lock: they may have answered, or another tick got here first
    const [q] = await readQuiet(tx, istDate(now), [projectId]);
    if (!isDue(q, istDate(now))) return refused(`nothing is due on ${projectId}`);
    const { kind, key, day, startIso } = q.next;

    if (kind === "pause" || kind === "close") {
      const by = await whoDecided(tx);
      if (!by) return refused("there is no admin");
      const [c] = await tx.select({ name: client.contactName }).from(client).where(eq(client.id, p.clientId));
      const set = kind === "pause" ? { pausedAt: now } : { closedAt: now };
      const action = kind === "pause" ? PAUSED : CLOSED;
      await tx.update(project).set({ ...set, rev: p.rev + 1 }).where(eq(project.id, projectId));
      await tx.insert(activity).values({ projectId, initials: US, text: `${kind === "pause" ? "Paused" : "Closed"} after ${q.days} days without an answer from ${firstName(c?.name ?? p.name)}`, at: now });
      await tx.insert(audit).values({
        crewId: by,
        projectId,
        action,
        before: { pausedAt: p.pausedAt?.toISOString() ?? null, closedAt: null },
        after: { pausedAt: (kind === "pause" ? now : p.pausedAt)?.toISOString() ?? null, closedAt: kind === "close" ? now.toISOString() : null, key, automation: "chase" },
        at: now,
      });
    }
    await enqueue(tx, { kind: "chase", key, payload: { projectId, day, startIso }, runAfter: now });
    return { kind: "done" };
  });
});

/**
 * Start the clock of a project that waits on its client without one. The code before this column keeps serving for a while
 * after a deploy's migration, and again after a rollback, and hands projects over without it.
 */
export const startClocks = Effect.fn("startClocks")(function* (now: Date) {
  const { use } = yield* Db;
  yield* use((db) => db.update(project).set({ waitingSince: now }).where(and(eq(project.ball, "client"), isNull(project.waitingSince))));
});

/** Take every step that is due at `now`. Only in the daytime, so a project never pauses at night either. */
export const enqueueChase = Effect.fn("enqueueChase")(function* (now: Date) {
  if (!isDaytime(now)) return;
  const { use } = yield* Db;
  const due = yield* use(async (db) => ((await readOn(db, "chase")) ? readQuiet(db, istDate(now)) : []));
  for (const q of due) {
    if (!isDue(q, istDate(now))) continue;
    yield* takeStep(q.projectId, now).pipe(Effect.catchTags({ EditRefused: () => Effect.void, StaleEdit: () => Effect.void }));
  }
});
