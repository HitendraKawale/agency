// The price of a change as an email, 10 seconds or more after a crew member sent it (lib/changes/write.ts enqueues it, and
// Undo makes it a draft again and drops this job before then). It is read again first: one that was withdrawn or answered in
// the meantime isn't sent, and its dates are the ones the client's page shows.
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { Effect } from "effect";
import { authOrigins } from "@/lib/auth/auth";
import { endMove, isWaiting, priceMove } from "@/lib/changes/change";
import { readProjectChanges } from "@/lib/changes/load";
import { Db } from "@/lib/db/db";
import { acceptance, change, client, crew, project } from "@/lib/db/schema";
import { readProjectWork } from "@/lib/work/load";
import { ChangeEmail, changeSubject } from "./emails/change";
import { sendLetter } from "./letter";
import { JobFailed, type Job } from "./outbox";
import { mailIconUrl } from "@/lib/icons/store";
import { answersTo } from "./reply-to";
import { REPLY_TO_ME, signOf } from "./sign";

export const runChange = Effect.fn("change")(function* (job: Job) {
  const { use } = yield* Db;
  const id = Number(job.payload.changeId);
  if (!Number.isInteger(id)) return yield* new JobFailed({ message: "no changeId in the payload", retryable: false });

  const row = yield* use(async (db) => {
    const [row] = await db
      .select({ projectId: change.projectId, pricedBy: change.pricedBy, icon: project.icon, from: crew.name, replyTo: crew.email, to: client.contactEmail, contact: client.contactName, plan: acceptance.plan, pricePaise: acceptance.pricePaise })
      .from(change)
      .innerJoin(crew, eq(crew.id, change.pricedBy))
      .innerJoin(project, eq(project.id, change.projectId))
      .innerJoin(client, eq(client.id, project.clientId))
      .innerJoin(acceptance, eq(acceptance.projectId, project.id))
      .where(and(eq(change.id, id), isNotNull(project.sharedAt), isNull(project.closedAt), isNull(project.pausedAt)));
    if (!row) return null;
    const base = authOrigins().baseURL;
    const [changes, work, replyTo, sign] = await Promise.all([readProjectChanges(db, row.projectId), readProjectWork(db, row.projectId), answersTo(db, row.replyTo), signOf(db, base, row.pricedBy, REPLY_TO_ME)]);
    return { ...row, changes, work, replyTo, base, sign };
  }).pipe(Effect.mapError((e) => new JobFailed({ message: `database: ${String(e.cause)}`, retryable: true })));
  const c = row?.changes.find((x) => x.id === id);
  if (!row?.work || !c || !isWaiting(c) || c.pricePaise === null) return;
  const { from, replyTo, to, contact, projectId, work, changes, plan, pricePaise, base, sign, icon } = row;
  if (!to || !replyTo) return yield* new JobFailed({ message: `${to ? from : projectId} has no email address`, retryable: false });

  const props = { base, change: { ...c, pricePaise: c.pricePaise }, project: work.title, contact, total: priceMove({ plan, pricePaise }, changes, c), move: endMove(work, c.days), icon: icon && mailIconUrl(base, icon), sign, url: `${base}/c/${projectId}/changes/${id}` };
  yield* sendLetter({ from, replyTo, to, projectId, subject: changeSubject(props.change), body: ChangeEmail(props), key: job.key });
});
