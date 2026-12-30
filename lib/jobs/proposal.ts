// A sent proposal version as an email, 10 seconds or more after it was sent (lib/proposals/write.ts enqueues it, and
// Undo deletes the version and this job before then). The facts are the version's own, so they are what the client
// will read on the page; the address is read when it is sent. A version that has been replaced is never emailed, so a
// late one can't arrive after the version that replaced it.
import { and, asc, eq, gt } from "drizzle-orm";
import { Effect } from "effect";
import { authOrigins } from "@/lib/auth/auth";
import { Db } from "@/lib/db/db";
import { client, crew, project, proposal, proposalVersion } from "@/lib/db/schema";
import { mailIconUrl } from "@/lib/icons/store";
import { answersTo } from "./reply-to";
import { REPLY_TO_ME, signOf } from "./sign";
import ProposalEmail, { subjectOf } from "./emails/proposal";
import { sendLetter } from "./letter";
import { JobFailed, UNDO_MS, type Job } from "./outbox";

export const runProposal = Effect.fn("proposal")(function* (job: Job, now: Date) {
  const { use } = yield* Db;
  const id = Number(job.payload.versionId);
  if (!Number.isInteger(id)) return yield* new JobFailed({ message: "no versionId in the payload", retryable: false });

  const row = yield* use(async (db) => {
    const [row] = await db
      .select({ v: proposalVersion, number: proposal.number, from: crew.name, replyTo: crew.email, to: client.contactEmail, contact: client.contactName, clientName: client.name, icon: project.icon })
      .from(proposalVersion)
      .innerJoin(proposal, eq(proposal.projectId, proposalVersion.projectId))
      .innerJoin(crew, eq(crew.id, proposalVersion.sentBy))
      .innerJoin(project, eq(project.id, proposalVersion.projectId))
      .innerJoin(client, eq(client.id, project.clientId))
      .where(eq(proposalVersion.id, id));
    if (!row) return null;
    const [next] = await db
      .select({ version: proposalVersion.version, sentAt: proposalVersion.sentAt })
      .from(proposalVersion)
      .where(and(eq(proposalVersion.projectId, row.v.projectId), gt(proposalVersion.version, row.v.version)))
      .orderBy(asc(proposalVersion.version))
      .limit(1);
    const base = authOrigins().baseURL;
    return { ...row, next, base, replyTo: await answersTo(db, row.replyTo), sign: await signOf(db, base, row.v.sentBy, REPLY_TO_ME) };
  }).pipe(Effect.mapError((e) => new JobFailed({ message: `database: ${String(e.cause)}`, retryable: true })));
  if (!row) return; // undone
  const { v, number, from, replyTo, to, contact, clientName, next, base, icon, sign } = row;
  if (next) {
    // until then it can be taken back, and this version stands again
    const replaced = now.getTime() - next.sentAt.getTime() >= UNDO_MS;
    return yield* new JobFailed({ message: `version ${next.version} ${replaced ? "replaced" : "may replace"} version ${v.version}`, retryable: !replaced });
  }
  if (!to || !replyTo) return yield* new JobFailed({ message: `${to ? from : v.projectId} has no email address`, retryable: false });

  const facts = { base, number, version: v.version, clientName, contact, note: v.note, content: v.content, icon: icon && mailIconUrl(base, icon), sign, url: `${base}/c/${v.projectId}/proposal` };
  yield* sendLetter({ from, replyTo, to, projectId: v.projectId, subject: subjectOf(facts), body: ProposalEmail(facts), key: job.key });
});
