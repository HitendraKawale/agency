// The emails about the work, each as an outbox job. A crew member pressed something for three of them (an update that is At
// risk or Late, a phase to approve, something we don't have), so they always go, 10 seconds later. The fourth goes by
// itself: On track updates wait for Tuesday and Friday at 09:00, one email per project, while an admin has that turned on
// (lib/automations.ts). Each reads the project again first and sends nothing that is no longer true.
import { and, eq, gt, inArray, isNotNull, isNull, lte } from "drizzle-orm";
import { Effect } from "effect";
import { authOrigins } from "@/lib/auth/auth";
import { isOn } from "@/lib/automations";
import { Db, type Database } from "@/lib/db/db";
import { automation, client, crew, phaseProgress, project, workUpdate } from "@/lib/db/schema";
import { addDays, istDate } from "@/lib/platform/format";
import { readProjectWork } from "@/lib/work/load";
import { nextPhase, updateTitle, type Work } from "@/lib/work/plan";
import { ApprovalEmail, approvalSubject, digestSubject, MissingEmail, missingSubject, UpdateEmail, UpdatesEmail } from "./emails/work";
import { sendLetter } from "./letter";
import { enqueue, JobFailed, UNDO_MS, type Job } from "./outbox";
import { mailIconUrl } from "@/lib/icons/store";
import type { Signed } from "./emails/parts";
import { answersTo } from "./reply-to";
import { REPLY_TO_ME, signOf } from "./sign";

type Found = { projectId: string; to: string; from: string; replyTo: string; work: Work; url: string; base: string; icon: string | null; sign: Signed };

export const asked = <A>(read: (db: Database) => Promise<A>) =>
  Effect.gen(function* () {
    const { use } = yield* Db;
    return yield* use(read).pipe(Effect.mapError((e) => new JobFailed({ message: `database: ${String(e.cause)}`, retryable: true })));
  });

/** Who to write to about project `id` and as whom, or null when there is nobody to: it is closed, paused, or not shared with them any more. */
export async function letterAbout(db: Database, id: string, crewId: string): Promise<Found | null> {
  const [p] = await db
    .select({ to: client.contactEmail, icon: project.icon })
    .from(project)
    .innerJoin(client, eq(client.id, project.clientId))
    .where(and(eq(project.id, id), isNotNull(project.sharedAt), isNull(project.closedAt), isNull(project.pausedAt)));
  const [by] = await db.select({ name: crew.name, email: crew.email }).from(crew).where(eq(crew.id, crewId));
  const base = authOrigins().baseURL;
  const [work, replyTo, sign] = await Promise.all([readProjectWork(db, id), answersTo(db, by?.email ?? null), signOf(db, base, crewId, REPLY_TO_ME)]);
  return p?.to && by && replyTo && work ? { projectId: id, to: p.to, from: by.name, replyTo, work, url: `${base}/c/${id}`, base, icon: p.icon && mailIconUrl(base, p.icon), sign } : null;
}

export const bad = (what: string) => new JobFailed({ message: `no ${what} in the payload`, retryable: false });
export const text = (v: unknown) => (typeof v === "string" ? v : null);

/** An update that is At risk or Late. */
export const runUpdate = Effect.fn("update")(function* (job: Job, now: Date) {
  const id = Number(job.payload.updateId);
  if (!Number.isInteger(id)) return yield* bad("updateId");
  const found = yield* asked(async (db) => {
    const [u] = await db.select().from(workUpdate).where(eq(workUpdate.id, id));
    return u && { letter: await letterAbout(db, u.projectId, u.crewId) };
  });
  const letter = found?.letter;
  const update = letter?.work.updates.find((u) => u.id === id);
  if (!letter || !update) return;
  yield* sendLetter({ ...letter, subject: updateTitle(update), body: UpdateEmail({ ...letter, update }), key: job.key });
  yield* asked((db) => db.update(workUpdate).set({ mailedAt: now }).where(eq(workUpdate.id, id)));
});

/** "Is this phase right?", unless they have answered, or were asked again since. */
export const runApproval = Effect.fn("approval")(function* (job: Job) {
  const [projectId, phaseId, askedAt] = [text(job.payload.projectId), text(job.payload.phaseId), text(job.payload.askedAt)];
  if (!projectId || !phaseId || !askedAt) return yield* bad("phase");
  const letter = yield* asked(async (db) => letterAbout(db, projectId, await askedBy(db, projectId, phaseId)));
  const phase = letter?.work.phases.find((p) => p.id === phaseId);
  if (!letter || phase?.askedAtIso !== askedAt) return;
  yield* sendLetter({ ...letter, subject: approvalSubject(phase.name), body: ApprovalEmail({ ...letter, phase, next: nextPhase(letter.work) }), key: job.key });
});

async function askedBy(db: Database, projectId: string, phaseId: string): Promise<string> {
  const [row] = await db.select({ askedBy: phaseProgress.askedBy }).from(phaseProgress).where(and(eq(phaseProgress.projectId, projectId), eq(phaseProgress.phaseId, phaseId)));
  return row?.askedBy ?? "";
}

/** Something they said was sent and we couldn't find, unless it has turned up. */
export const runMissing = Effect.fn("need")(function* (job: Job) {
  const [projectId, needId, crewId] = [text(job.payload.projectId), text(job.payload.needId), text(job.payload.crewId)];
  if (!projectId || !needId || !crewId) return yield* bad("need");
  const letter = yield* asked((db) => letterAbout(db, projectId, crewId));
  const need = letter?.work.needs.find((n) => n.id === needId);
  if (!letter || need?.state !== "open") return;
  yield* sendLetter({ ...letter, subject: missingSubject(need.label), body: MissingEmail({ ...letter, need, note: text(job.payload.note) ?? "" }), key: job.key });
});

/* ---- The digest ---- */

const DIGEST_DAYS = ["Tue", "Fri"];
/** 09:00 in India on the day `iso`. */
const slotOn = (iso: string) => new Date(`${iso}T09:00:00+05:30`);
const isDigestDay = (iso: string) => DIGEST_DAYS.includes(new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" }));

/** The last Tuesday or Friday 09:00 in India before `at`. */
export function digestBefore(at: Date): Date {
  let day = istDate(at);
  while (!isDigestDay(day) || slotOn(day) >= at) day = addDays(day, -1);
  return slotOn(day);
}

/**
 * On a Tuesday or a Friday from 09:00: one job for each project with an On track update posted before 09:00 that no email
 * has had. Turning it on sends nothing that was due before then, so an update from weeks ago stays unsent.
 */
export async function enqueueUpdates(db: Database, now: Date): Promise<void> {
  const day = istDate(now);
  const slot = slotOn(day);
  if (!isDigestDay(day) || now < slot) return;
  const [auto] = await db.select().from(automation).where(eq(automation.id, "updates"));
  if (!auto?.on || auto.at > slot) return;
  const since = digestBefore(auto.at);
  const until = new Date(Math.min(slot.getTime(), now.getTime() - UNDO_MS));
  const due = await db
    .selectDistinct({ projectId: workUpdate.projectId })
    .from(workUpdate)
    .innerJoin(project, eq(project.id, workUpdate.projectId))
    .where(and(isNull(workUpdate.mailedAt), eq(workUpdate.health, "ontrack"), gt(workUpdate.at, since), lte(workUpdate.at, until), isNotNull(project.sharedAt), isNull(project.closedAt), isNull(project.pausedAt)));
  for (const { projectId } of due) {
    await enqueue(db, { kind: "updates", key: `updates:${projectId}:${day}`, payload: { projectId, since: since.toISOString(), until: until.toISOString() }, runAfter: now });
  }
}

export const runUpdates = Effect.fn("updates")(function* (job: Job, now: Date) {
  const [projectId, since, until] = [text(job.payload.projectId), text(job.payload.since), text(job.payload.until)];
  if (!projectId || !since || !until) return yield* bad("project");
  const found = yield* asked(async (db) => {
    // turned off since it was enqueued
    if (!(await isOn(db, "updates"))) return null;
    const rows = await db
      .select({ id: workUpdate.id, crewId: workUpdate.crewId })
      .from(workUpdate)
      .where(and(eq(workUpdate.projectId, projectId), isNull(workUpdate.mailedAt), eq(workUpdate.health, "ontrack"), gt(workUpdate.at, new Date(since)), lte(workUpdate.at, new Date(until))))
      .orderBy(workUpdate.id);
    const newest = rows.at(-1);
    return newest ? { ids: rows.map((r) => r.id), letter: await letterAbout(db, projectId, newest.crewId) } : null;
  });
  if (!found?.letter) return;
  const { ids, letter } = found;
  const updates = letter.work.updates.filter((u) => ids.includes(u.id));
  const body = UpdatesEmail({ ...letter, updates });
  if (!body) return;
  yield* sendLetter({ ...letter, subject: digestSubject(updates, letter.work.title), body, key: job.key });
  yield* asked((db) => db.update(workUpdate).set({ mailedAt: now }).where(inArray(workUpdate.id, ids)));
});
