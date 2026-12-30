// The emails about a project that waits on its client: the clock's (lib/chase/steps.ts enqueues them, `chase:<project>:<start>:
// <day>`) and a nudge someone pressed (`nudge:<project>:<day>`). Each looks again first. One that is no longer true is dropped
// without a trace, because a job marked done is what lets the next step follow.
import { eq } from "drizzle-orm";
import { Effect } from "effect";
import { authOrigins } from "@/lib/auth/auth";
import { readOn } from "@/lib/automations";
import { readAsks } from "@/lib/chase/asks";
import { dayAfter, steps } from "@/lib/chase/clock";
import { readQuiet } from "@/lib/chase/load";
import { CLOSED, PAUSED, silenceKey } from "@/lib/chase/wake";
import type { Database } from "@/lib/db/db";
import { activity, client, outbox, project } from "@/lib/db/schema";
import { firstName, istDate, shortDate } from "@/lib/platform/format";
import { mailIconUrl } from "@/lib/icons/store";
import { closedEmail, closingEmail, pausedEmail, waitingEmail, type ChaseEmailProps } from "./emails/chase";
import { sendLetter } from "./letter";
import { JobFailed, type Job } from "./outbox";
import { signerOf } from "./reply-to";
import { REPLY_TO_ME, signOf } from "./sign";
import { asked } from "./work";

/** What an email about project `id` says and who it is from: `crewId`, or else the project's owner, or whoever switched chasing on. */
async function letterFor(db: Database, id: string, now: Date, crewId?: string): Promise<(ChaseEmailProps & { to: string; replyTo: string; from: string; projectId: string }) | null> {
  const [row] = await db.select({ p: project, contact: client.contactName, to: client.contactEmail }).from(project).innerJoin(client, eq(client.id, project.clientId)).where(eq(project.id, id));
  if (!row?.to) return null;
  const on = await readOn(db, "chase");
  const [signer, { title, asks }] = await Promise.all([signerOf(db, [crewId, row.p.ownerId, on?.by]), readAsks(db, id, now)]);
  if (!signer) return null;
  const { sharedAt, waitingSince, pausedAt, icon } = row.p;
  const base = authOrigins().baseURL;
  const sign = await signOf(db, base, signer.id, REPLY_TO_ME);
  return { ...signer, projectId: id, base, sign, icon: icon && mailIconUrl(base, icon), to: row.to, contact: row.contact, title, asks, sinceIso: istDate(waitingSince ?? now), todayIso: istDate(now), pausedIso: pausedAt && istDate(pausedAt), url: sharedAt ? `${base}/c/${id}` : null };
}

const bad = (message: string) => new JobFailed({ message, retryable: false });

/** Whether the step this job tells the client about still stands. */
async function stands(db: Database, job: Job, projectId: string, kind: (typeof steps)[number]["kind"], now: Date): Promise<boolean> {
  if (kind !== "pause" && kind !== "close") {
    const [q] = await readQuiet(db, istDate(now), [projectId]);
    return q?.next?.key === job.key;
  }
  // these say what has happened, so they go even if chasing has been switched off since
  const [p] = await db.select().from(project).where(eq(project.id, projectId));
  if (kind === "close") return Boolean(p?.closedAt) && (await silenceKey(db, projectId, CLOSED, p?.closedAt ?? now)) === job.key;
  return Boolean(p?.pausedAt && !p.closedAt) && (await silenceKey(db, projectId, PAUSED, p?.pausedAt ?? now)) === job.key;
}

export const runChase = Effect.fn("chase")(function* (job: Job, now: Date) {
  const { projectId, day, startIso } = job.payload;
  const step = steps.find((s) => s.day === day);
  if (typeof projectId !== "string" || typeof startIso !== "string" || !step) return yield* bad("no step in the payload");
  const { kind } = step;
  if (!(yield* asked((db) => stands(db, job, projectId, kind, now)))) {
    yield* asked((db) => db.delete(outbox).where(eq(outbox.id, job.id)));
    return;
  }
  const letter = yield* asked((db) => letterFor(db, projectId, now));
  if (!letter) return yield* bad(`${projectId} has no email address`);
  const todayIso = istDate(now);
  const pausesIso = dayAfter(startIso, "pause", "warn", todayIso);
  const closesIso = dayAfter(startIso, "close", kind === "last" ? "last" : "closing", todayIso);
  const built = kind === "warn" ? waitingEmail(letter, pausesIso) : kind === "pause" ? pausedEmail(letter) : kind === "close" ? closedEmail(letter) : closingEmail(letter, closesIso, kind === "last");
  yield* sendLetter({ ...letter, ...built, key: job.key });
  // pausing and closing have their own lines
  if (kind === "pause" || kind === "close") return;
  const text = `${firstName(letter.contact)} was told it ${kind === "warn" ? `pauses on ${shortDate(pausesIso)}` : `closes on ${shortDate(closesIso)}`} without an answer`;
  yield* asked((db) => db.insert(activity).values({ projectId, initials: "BI", text, at: now }));
});

export const runNudge = Effect.fn("nudge")(function* (job: Job, now: Date) {
  const { projectId, crewId } = job.payload;
  if (typeof projectId !== "string" || typeof crewId !== "string") return yield* bad("no project in the payload");
  // they answered in the ten seconds since
  const [still] = yield* asked((db) => readQuiet(db, istDate(now), [projectId]));
  if (!still) return;
  const letter = yield* asked((db) => letterFor(db, projectId, now, crewId));
  if (!letter) return yield* bad(`${projectId} has no email address`);
  yield* sendLetter({ ...letter, ...waitingEmail(letter, null), key: job.key });
});
