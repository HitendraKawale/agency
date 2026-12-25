// /admin/jobs: the outbox as people read it. Dead first, then what is waiting and running, then what was done in the last
// day, and what someone dismissed. What a job is about is found from the ids in its payload, whatever its kind, so a new
// kind reads well without touching this file.
import { and, desc, eq, gt, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { Effect } from "effect";
import { Db, type Database } from "@/lib/db/db";
import { application, broadcast, change, invoice, message, outbox, payment, payout, project, proposalVersion, referrer, workUpdate } from "@/lib/db/schema";
import { shortDate } from "@/lib/platform/format";
import { isDismissed } from "./dead";
import { dayOfKey, groupOf, jobGroups, jobName, plainError, type JobRow, type JobsData } from "./kinds";
import { MAX_ATTEMPTS, type Job } from "./outbox";

const DAY = 86_400_000;
const SHOWN = 200;

type Subject = { projectId: string | null; name: string | null; what?: string };

/** What each payload id points at, asked for once per kind of id. */
async function subjects(db: Pick<Database, "select">, jobs: readonly Job[]): Promise<(job: Job) => Subject | null> {
  const numbers = (field: string) => [...new Set(jobs.map((j) => Number(j.payload[field])).filter((n) => Number.isInteger(n) && n > 0))];
  const words = (field: string) => [...new Set(jobs.flatMap((j) => (typeof j.payload[field] === "string" ? [j.payload[field]] : [])))];
  const found = new Map<string, Subject>();
  const keep = (field: string, rows: readonly (Subject & { id: number | string })[]) => rows.forEach(({ id, ...s }) => found.set(`${field}:${id}`, s));
  const named = { projectId: project.id, name: project.name };

  const ids = { message: numbers("messageId"), version: numbers("versionId"), invoice: numbers("invoiceId"), payment: numbers("paymentId"), payout: numbers("payoutId"), update: numbers("updateId"), change: numbers("changeId"), broadcast: numbers("broadcastId"), application: numbers("applicationId"), project: words("projectId"), referrer: words("referrerId") };
  await Promise.all([
    ids.project.length && db.select({ id: project.id, ...named }).from(project).where(inArray(project.id, ids.project)).then((r) => keep("projectId", r)),
    ids.message.length && db.select({ id: message.id, ...named }).from(message).innerJoin(project, eq(project.id, message.projectId)).where(inArray(message.id, ids.message)).then((r) => keep("messageId", r)),
    ids.version.length && db.select({ id: proposalVersion.id, ...named, version: proposalVersion.version }).from(proposalVersion).innerJoin(project, eq(project.id, proposalVersion.projectId)).where(inArray(proposalVersion.id, ids.version)).then((r) => keep("versionId", r.map(({ version, ...x }) => ({ ...x, what: `version ${version}` })))),
    ids.invoice.length && db.select({ id: invoice.id, ...named, number: invoice.number }).from(invoice).innerJoin(project, eq(project.id, invoice.projectId)).where(inArray(invoice.id, ids.invoice)).then((r) => keep("invoiceId", r.map(({ number, ...x }) => ({ ...x, what: number ?? undefined })))),
    ids.payment.length && db.select({ id: payment.id, ...named, number: invoice.number }).from(payment).innerJoin(invoice, eq(invoice.id, payment.invoiceId)).innerJoin(project, eq(project.id, invoice.projectId)).where(inArray(payment.id, ids.payment)).then((r) => keep("paymentId", r.map(({ number, ...x }) => ({ ...x, what: number ?? undefined })))),
    ids.payout.length && db.select({ id: payout.id, name: referrer.name }).from(payout).innerJoin(referrer, eq(referrer.id, payout.referrerId)).where(inArray(payout.id, ids.payout)).then((r) => keep("payoutId", r.map((x) => ({ ...x, projectId: null })))),
    ids.update.length && db.select({ id: workUpdate.id, ...named }).from(workUpdate).innerJoin(project, eq(project.id, workUpdate.projectId)).where(inArray(workUpdate.id, ids.update)).then((r) => keep("updateId", r)),
    ids.change.length && db.select({ id: change.id, ...named, what: change.title }).from(change).innerJoin(project, eq(project.id, change.projectId)).where(inArray(change.id, ids.change)).then((r) => keep("changeId", r)),
    ids.broadcast.length && db.select({ id: broadcast.id, name: broadcast.subject }).from(broadcast).where(inArray(broadcast.id, ids.broadcast)).then((r) => keep("broadcastId", r.map((x) => ({ ...x, projectId: null })))),
    ids.application.length && db.select({ id: application.id, name: application.name, what: application.role }).from(application).where(inArray(application.id, ids.application)).then((r) => keep("applicationId", r.map((x) => ({ ...x, projectId: null })))),
    ids.referrer.length && db.select({ id: referrer.id, name: referrer.name }).from(referrer).where(inArray(referrer.id, ids.referrer)).then((r) => keep("referrerId", r.map((x) => ({ ...x, projectId: null })))),
  ]);
  // the most telling id first: an invoice's number says more than its project
  const order = ["invoiceId", "paymentId", "payoutId", "versionId", "changeId", "messageId", "updateId", "broadcastId", "applicationId", "referrerId", "projectId"];
  return (job) => {
    for (const field of order) {
      const s = found.get(`${field}:${String(job.payload[field])}`);
      if (s) return s;
    }
    return typeof job.payload.subject === "string" ? { projectId: null, name: job.payload.subject } : null;
  };
}

const said = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value)) ?? "";

/** The jobs worth showing at `now`. `admin` keeps the errors and payloads in; `priced` keeps invoice numbers. */
export const loadJobs = Effect.fn("loadJobs")(function* ({ admin, priced, now = new Date() }: { admin: boolean; priced: boolean; now?: Date }) {
  const { use } = yield* Db;
  return yield* use(async (db): Promise<JobsData> => {
    const lately = new Date(now.getTime() - DAY);
    const [open, dead, done, [n]] = await Promise.all([
      db.select().from(outbox).where(and(isNull(outbox.doneAt), isNull(outbox.deadAt))).orderBy(outbox.runAfter, outbox.id).limit(SHOWN),
      db.select({ job: outbox, dismissed: isDismissed }).from(outbox).where(and(isNotNull(outbox.deadAt), or(sql`not ${isDismissed}`, gt(outbox.deadAt, new Date(now.getTime() - 30 * DAY))))).orderBy(desc(outbox.deadAt), desc(outbox.id)).limit(SHOWN),
      db.select().from(outbox).where(gt(outbox.doneAt, lately)).orderBy(desc(outbox.doneAt), desc(outbox.id)).limit(50),
      db
        .select({
          running: sql<number>`(count(*) filter (where ${outbox.doneAt} is null and ${outbox.deadAt} is null and ${outbox.lockedUntil} > ${now}))::int`,
          open: sql<number>`(count(*) filter (where ${outbox.doneAt} is null and ${outbox.deadAt} is null))::int`,
          done: sql<number>`(count(*) filter (where ${outbox.doneAt} > ${lately}))::int`,
          dead: sql<number>`(count(*) filter (where ${outbox.deadAt} is not null and not ${isDismissed}))::int`,
        })
        .from(outbox),
    ]);
    const all = [...dead, ...[...open, ...done].map((job) => ({ job, dismissed: false }))];
    const about = await subjects(db, all.map((x) => x.job));
    const jobs = all.map(({ job, dismissed }): JobRow => {
      const s = about(job);
      const day = dayOfKey(job.key);
      const invoiced = job.kind === "invoice" || job.kind === "receipt" || "invoiceId" in job.payload || "paymentId" in job.payload;
      const facts = [s?.name, invoiced && !priced ? null : s?.what, day && shortDate(day)];
      return {
        id: job.id,
        group: groupOf(job, dismissed, now),
        name: jobName(job.kind),
        about: facts.filter(Boolean).join(", "),
        projectId: s?.projectId ?? null,
        // a job that worked did so on the try after the ones that failed
        tries: Math.min(MAX_ATTEMPTS, job.attempts + (job.doneAt ? 1 : 0)),
        createdIso: job.createdAt.toISOString(),
        atIso: (job.deadAt ?? job.doneAt ?? job.runAfter).toISOString(),
        reason: admin && job.lastError ? plainError(job.lastError) : null,
        error: admin ? job.lastError : null,
        details: admin ? [{ label: "Key", value: job.key }, ...Object.entries(job.payload).map(([label, value]) => ({ label, value: said(value) }))] : null,
      };
    });
    return { jobs: jobGroups.flatMap((g) => jobs.filter((j) => j.group === g)), totals: { dead: n?.dead ?? 0, waiting: (n?.open ?? 0) - (n?.running ?? 0), running: n?.running ?? 0, done: n?.done ?? 0, dismissed: dead.filter((x) => x.dismissed).length }, nowIso: now.toISOString() };
  });
});
