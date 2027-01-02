// A crew reply as an email, 10 seconds or more after it was written (lib/inbox/write.ts enqueues it, and Undo
// deletes the message and this job before then). It comes from "<name> at Blank"; an answer goes to the crew
// member's own address, because the Inbox can't receive email yet. It quotes what it answers: the message it was written
// to, or else the client's last from /c, or their request. One that answers nothing quotes nothing. Files stay in /c, and it names them. What they wrote about says where the link goes: the proposal, or their messages. The address is read when it is sent, so a contact corrected after a failure is
// the one the next try uses.
import { and, asc, desc, eq, isNotNull, lt } from "drizzle-orm";
import { Effect } from "effect";
import { authOrigins } from "@/lib/auth/auth";
import { Db } from "@/lib/db/db";
import { attachment, client, crew, message, project, proposal, request } from "@/lib/db/schema";
import { sentLine } from "@/lib/platform/desk";
import { pieceOf } from "@/lib/projects/files";
import { followPath } from "@/lib/requests/link";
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
      .select({ projectId: message.projectId, body: message.body, answers: message.answers, anchor: message.anchor, sharedAt: project.sharedAt, crewId: message.crewId, name: crew.name, replyTo: crew.email, contact: client.contactEmail, clientName: client.name, r: request, number: proposal.number })
      .from(message)
      .innerJoin(crew, eq(crew.id, message.crewId))
      .innerJoin(project, eq(project.id, message.projectId))
      .innerJoin(client, eq(client.id, project.clientId))
      .leftJoin(request, eq(request.projectId, project.id))
      .leftJoin(proposal, eq(proposal.projectId, project.id))
      .where(eq(message.id, id))
      .limit(1);
    if (!row) return null;
    const alone = row.answers === id;
    const files = await db.select({ id: attachment.id, name: attachment.name, kind: attachment.kind, seconds: attachment.seconds, peaks: attachment.peaks }).from(attachment).where(eq(attachment.messageId, id)).orderBy(asc(attachment.at), asc(attachment.id));
    const [asked] = await db
      .select({ body: message.body, at: message.at, kind: message.kind, anchor: message.anchor })
      .from(message)
      .where(and(eq(message.projectId, row.projectId), isNotNull(message.clientName), lt(message.id, id), row.answers === null || alone ? undefined : eq(message.id, row.answers)))
      .orderBy(desc(message.id))
      .limit(1);
    const base = authOrigins().baseURL;
    return { ...row, asked: alone ? undefined : asked, alone, files: files.map(pieceOf), base, replyTo: await answersTo(db, row.replyTo), sign: await signOf(db, base, row.crewId, REPLY_TO_ME) };
  }).pipe(Effect.mapError((e) => new JobFailed({ message: `database: ${String(e.cause)}`, retryable: true })));
  if (!row) return; // undone
  if (!row.replyTo) return yield* new JobFailed({ message: `${row.name} has no address for the answer to go to`, retryable: false });
  const to = row.contact ?? row.r?.email;
  if (!to) return yield* new JobFailed({ message: `${row.projectId} has no contact email`, retryable: false });

  const { asked, alone, files, r, number } = row;
  const wrote = asked?.body ? { details: asked.body, at: asked.at } : !asked && !alone && r ? { details: r.details, at: r.at } : null;
  const home = `${row.base}/c/${row.projectId}`;
  const page = r && followPath(r.id);
  const aboutWork = asked?.kind === "message";
  // a request they added to this project from the returning-client link reads as a request: no link into /c, which they may not have
  const fromForm = asked?.kind === "request";
  const links = alone ? { proposalUrl: null, ...(row.sharedAt && { projectUrl: home }) } : aboutWork ? { proposalUrl: null, activityUrl: `${home}/activity` } : { proposalUrl: asked && !fromForm ? `${home}/proposal` : null, ...(page && (!asked || fromForm) && { requestUrl: `${row.base}${page}` }) };
  const subject = alone ? `About ${row.anchor ?? "your project"}` : aboutWork ? `Your message about ${asked.anchor ?? "the project"}` : asked && !fromForm && number ? `Your ${asked.kind === "changes" ? "changes to" : "question about"} proposal ${number}` : SUBJECT;
  yield* sendLetter({ from: row.name, replyTo: row.replyTo, to, projectId: row.projectId, subject, body: Reply({ base: row.base, body: row.body, files: files.length ? sentLine(files) : null, about: row.clientName, sign: row.sign, wrote, ...links }), key: job.key });
});
