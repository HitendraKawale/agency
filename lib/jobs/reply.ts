// A crew reply as an email, 10 seconds or more after it was written (lib/inbox/write.ts enqueues it, and Undo
// deletes the message and this job before then). It comes from "<name> at Blank"; an answer goes to the crew
// member's own address, because the Inbox can't receive email yet. It quotes what it answers: the client's last
// message from /c, or their request. What they wrote about says where the link goes: the proposal, or their messages. The address is read when it is sent, so a contact corrected after a failure is
// the one the next try uses.
import { and, desc, eq, isNotNull, lt } from "drizzle-orm";
import { Effect } from "effect";
import { authOrigins } from "@/lib/auth/auth";
import { Db } from "@/lib/db/db";
import { client, crew, message, project, proposal, request } from "@/lib/db/schema";
import { answersTo } from "./reply-to";
import { REPLY_TO_ME, signOf } from "./sign";
import Reply, { SUBJECT } from "./emails/reply";
import { sendLetter } from "./letter";
import { JobFailed, type Job } from "./outbox";

export const runReply = Effect.fn("reply")(function* (job: Job) {
  const { use } = yield* Db;
  const id = Number(job.payload.messageId);
  if (!Number.isInteger(id)) return yield* new JobFailed({ message: "no messageId in the payload", retryable: false });

  const row = yield* use(async (db) => {
    const [row] = await db
      .select({ projectId: message.projectId, body: message.body, crewId: message.crewId, name: crew.name, replyTo: crew.email, contact: client.contactEmail, clientName: client.name, r: request, number: proposal.number })
      .from(message)
      .innerJoin(crew, eq(crew.id, message.crewId))
      .innerJoin(project, eq(project.id, message.projectId))
      .innerJoin(client, eq(client.id, project.clientId))
      .leftJoin(request, eq(request.projectId, project.id))
      .leftJoin(proposal, eq(proposal.projectId, project.id))
      .where(eq(message.id, id))
      .limit(1);
    if (!row) return null;
    const [asked] = await db
      .select({ body: message.body, at: message.at, kind: message.kind, anchor: message.anchor })
      .from(message)
      .where(and(eq(message.projectId, row.projectId), isNotNull(message.clientName), lt(message.id, id)))
      .orderBy(desc(message.id))
      .limit(1);
    const base = authOrigins().baseURL;
    return { ...row, asked, base, replyTo: await answersTo(db, row.replyTo), sign: await signOf(db, base, row.crewId, REPLY_TO_ME) };
  }).pipe(Effect.mapError((e) => new JobFailed({ message: `database: ${String(e.cause)}`, retryable: true })));
  if (!row) return; // undone
  if (!row.replyTo) return yield* new JobFailed({ message: `${row.name} has no address for the answer to go to`, retryable: false });
  const to = row.contact ?? row.r?.email;
  if (!to) return yield* new JobFailed({ message: `${row.projectId} has no contact email`, retryable: false });

  const { asked, r, number } = row;
  const wrote = asked ? { details: asked.body, at: asked.at } : r && { details: r.details, at: r.at };
  const home = `${row.base}/c/${row.projectId}`;
  const aboutWork = asked?.kind === "message";
  // a request they added to this project from the returning-client link reads as a request: no link into /c, which they may not have
  const fromForm = asked?.kind === "request";
  const links = aboutWork ? { proposalUrl: null, messagesUrl: `${home}/messages` } : { proposalUrl: asked && !fromForm ? `${home}/proposal` : null };
  const subject = aboutWork ? `Your message about ${asked.anchor ?? "the project"}` : asked && !fromForm && number ? `Your ${asked.kind === "changes" ? "changes to" : "question about"} proposal ${number}` : SUBJECT;
  yield* sendLetter({ from: row.name, replyTo: row.replyTo, to, projectId: row.projectId, subject, body: Reply({ base: row.base, body: row.body, about: row.clientName, sign: row.sign, wrote, ...links }), key: job.key });
});
