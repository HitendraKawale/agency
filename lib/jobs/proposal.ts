// A sent proposal version as an email, 10 seconds or more after it was sent (lib/proposals/write.ts enqueues it, and
// Undo deletes the version and this job before then). The facts are the version's own, so they are what the client
// will read on the page; the address is read when it is sent.
import { eq } from "drizzle-orm";
import { Effect } from "effect";
import { authOrigins } from "@/lib/auth/auth";
import { Db } from "@/lib/db/db";
import { client, crew, project, proposal, proposalVersion } from "@/lib/db/schema";
import ProposalEmail, { subjectOf } from "./emails/proposal";
import { sendLetter } from "./letter";
import { JobFailed, type Job } from "./outbox";

export const runProposal = Effect.fn("proposal")(function* (job: Job) {
  const { use } = yield* Db;
  const id = Number(job.payload.versionId);
  if (!Number.isInteger(id)) return yield* new JobFailed({ message: "no versionId in the payload", retryable: false });

  const row = yield* use(async (db) => {
    const [row] = await db
      .select({ v: proposalVersion, number: proposal.number, from: crew.name, replyTo: crew.email, to: client.contactEmail, contact: client.contactName, clientName: client.name })
      .from(proposalVersion)
      .innerJoin(proposal, eq(proposal.projectId, proposalVersion.projectId))
      .innerJoin(crew, eq(crew.id, proposalVersion.sentBy))
      .innerJoin(project, eq(project.id, proposalVersion.projectId))
      .innerJoin(client, eq(client.id, project.clientId))
      .where(eq(proposalVersion.id, id));
    return row;
  }).pipe(Effect.mapError((e) => new JobFailed({ message: `database: ${String(e.cause)}`, retryable: true })));
  if (!row) return; // undone
  const { v, number, from, replyTo, to, contact, clientName } = row;
  if (!to || !replyTo) return yield* new JobFailed({ message: `${to ? from : v.projectId} has no email address`, retryable: false });

  const facts = { number, version: v.version, clientName, contact, note: v.note, content: v.content, from, url: `${authOrigins().baseURL}/c/${v.projectId}/proposal` };
  yield* sendLetter({ from, replyTo, to, subject: subjectOf(facts), body: ProposalEmail(facts), key: job.key });
});
