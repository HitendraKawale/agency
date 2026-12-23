// A crew reply as an email, 10 seconds or more after it was written (lib/inbox/write.ts enqueues it, and Undo
// deletes the message and this job before then). It comes from "<name> at Blank"; an answer goes to the crew
// member's own address, because the Inbox can't receive email yet. The address is read when it is sent, so a
// contact corrected after a failure is the one the next try uses.
import { asc, eq } from "drizzle-orm";
import { Effect } from "effect";
import { plainTextSelectors, render } from "react-email";
import { Db } from "@/lib/db/db";
import { client, crew, message, project, request } from "@/lib/db/schema";
import Reply, { SUBJECT } from "./emails/reply";
import { Mailer } from "./mail";
import { JobFailed, type Job } from "./outbox";

const ADDRESS = "requests@blankinterfaces.com";

export const runReply = Effect.fn("reply")(function* (job: Job) {
  const { use } = yield* Db;
  const mailer = yield* Mailer;
  const id = Number(job.payload.messageId);
  if (!Number.isInteger(id)) return yield* new JobFailed({ message: "no messageId in the payload", retryable: false });

  const row = yield* use(async (db) => {
    const [row] = await db
      .select({ body: message.body, name: crew.name, replyTo: crew.email, contact: client.contactEmail, email: request.email, details: request.details, at: request.at })
      .from(message)
      .innerJoin(crew, eq(crew.id, message.crewId))
      .innerJoin(project, eq(project.id, message.projectId))
      .innerJoin(client, eq(client.id, project.clientId))
      .innerJoin(request, eq(request.projectId, project.id))
      .where(eq(message.id, id))
      .orderBy(asc(request.id))
      .limit(1);
    return row;
  }).pipe(Effect.mapError((e) => new JobFailed({ message: `database: ${String(e.cause)}`, retryable: true })));
  if (!row) return; // undone
  if (!row.replyTo) return yield* new JobFailed({ message: `${row.name} has no address for the answer to go to`, retryable: false });
  const replyTo = row.replyTo;

  const email = Reply({ body: row.body, from: row.name, request: { details: row.details, at: row.at } });
  const [html, text] = yield* Effect.tryPromise({
    try: () => Promise.all([render(email), render(email, { plainText: true, htmlToTextOptions: { selectors: plainTextSelectors } })]),
    catch: (e) => new JobFailed({ message: `render: ${String(e)}`, retryable: false }),
  });
  yield* mailer
    .send({ from: `${row.name} at Blank <${ADDRESS}>`, to: [row.contact ?? row.email], reply_to: replyTo, subject: SUBJECT, html, text }, job.key)
    .pipe(Effect.mapError((e) => new JobFailed({ message: e.message, retryable: e.retryable })));
});
