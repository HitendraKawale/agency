// Monthly costs, on the 1st at 10:30 in India while an admin has that on: one email for each project that was live by the end of
// the month before and has lines, to whoever its invoices go to. A closed project still gets one, because what we built keeps
// running after the work ends; ending its lines is what stops it.
import { and, eq, exists, gt, isNotNull, isNull, lt, lte, notExists, notInArray, or, sql } from "drizzle-orm";
import { Effect } from "effect";
import { authOrigins } from "@/lib/auth/auth";
import { isOn, readOn } from "@/lib/automations";
import { readCosts } from "@/lib/costs/load";
import { Db } from "@/lib/db/db";
import { acceptance, audit, billing, client, costLine, outbox, project, proposalVersion, request } from "@/lib/db/schema";
import { istDate } from "@/lib/platform/format";
import { mailIconUrl } from "@/lib/icons/store";
import CostsEmail, { costsSubject } from "./emails/costs";
import { isDaytime, istMoment } from "./hours";
import { recipients } from "./invoice";
import { sendLetter } from "./letter";
import { enqueue, JobFailed, UNDO_MS, type Job } from "./outbox";
import { signerOf } from "./reply-to";
import { signOf } from "./sign";
import { asked } from "./work";

/** How late in the month it may still go, after an outage on the 1st. */
const LAST_DAY = 3;

export const enqueueCosts = Effect.fn("enqueueCosts")(function* (now: Date) {
  const todayIso = istDate(now);
  const month = todayIso.slice(0, 7);
  const slot = istMoment(`${month}-01`, "10:30");
  if (now < slot || todayIso > `${month}-0${LAST_DAY}` || !isDaytime(now)) return;
  const { use } = yield* Db;
  yield* use(async (db) => {
    const on = await readOn(db, "costs");
    if (!on || on.at > slot) return;
    // only what was there at 10:30 on the 1st: lines typed on the 2nd would go one by one, and the rest of them never
    const live = await db
      .select({ id: project.id })
      .from(project)
      .where(
        and(
          lte(project.sharedAt, slot),
          lt(project.launchedOn, `${month}-01`),
          exists(db.select({ id: costLine.id }).from(costLine).where(and(eq(costLine.projectId, project.id), isNull(costLine.endedAt)))),
          exists(db.select({ id: costLine.id }).from(costLine).where(and(eq(costLine.projectId, project.id), lte(costLine.createdAt, slot), or(isNull(costLine.endedAt), gt(costLine.endedAt, slot))))),
          // its live date wasn't set, or moved into the month before, since then
          notExists(
            db
              .select({ id: audit.id })
              .from(audit)
              .where(and(eq(audit.projectId, project.id), eq(audit.action, "live date"), gt(audit.at, slot), sql`coalesce(${audit.before}->>'launchedOn', '9999') >= ${`${month}-01`}`)),
          ),
          notInArray(project.id, db.select({ id: request.projectId }).from(request).where(isNotNull(request.spamAt))),
        ),
      );
    for (const { id } of live) await enqueue(db, { kind: "costs", key: `costs:${id}:${month}`, payload: { projectId: id, month }, runAfter: now });
  });
});

export const runCosts = Effect.fn("costs")(function* (job: Job, now: Date) {
  const { projectId } = job.payload;
  if (typeof projectId !== "string") return yield* new JobFailed({ message: "no project in the payload", retryable: false });
  const found = yield* asked(async (db) => {
    const costs = await readCosts(db, projectId, new Date(now.getTime() - UNDO_MS));
    const [row] = await db
      .select({ shared: project.sharedAt, ownerId: project.ownerId, icon: project.icon, clientName: client.name, contactName: client.contactName, contactEmail: client.contactEmail, billingEmail: billing.email, content: proposalVersion.content })
      .from(project)
      .innerJoin(client, eq(client.id, project.clientId))
      .leftJoin(billing, eq(billing.clientId, client.id))
      .leftJoin(acceptance, eq(acceptance.projectId, project.id))
      .leftJoin(proposalVersion, eq(proposalVersion.id, acceptance.versionId))
      .where(eq(project.id, projectId));
    if (!row?.shared || !costs.launchedIso || costs.launchedIso > istDate(now) || costs.lines.length === 0 || !(await isOn(db, "costs"))) {
      await db.delete(outbox).where(eq(outbox.id, job.id));
      return null;
    }
    const on = await readOn(db, "costs");
    const base = authOrigins().baseURL;
    const signer = await signerOf(db, [row.ownerId, on?.by]);
    return { ...row, lines: costs.lines, launchedIso: costs.launchedIso, base, signer, sign: await signOf(db, base, signer?.id, "Want to move a service to your own account, or cut one? Reply and we'll walk you through it.") };
  });
  if (!found) return;
  const { lines, launchedIso, contactName, contactEmail, billingEmail, content, signer, base, sign, icon, clientName } = found;
  const who = recipients(billingEmail, contactEmail);
  if (!who || !signer) return yield* new JobFailed({ message: `${projectId} has no email address`, retryable: false });
  const props = { base, title: content?.title.trim() || null, clientName, lines, launchedIso, contact: contactEmail ? { name: contactName, email: contactEmail } : null, icon: icon && mailIconUrl(base, icon), sign, url: `${base}/c/${projectId}/costs` };
  yield* sendLetter({ ...signer, ...who, projectId, subject: costsSubject(props), body: CostsEmail(props), key: job.key });
});
