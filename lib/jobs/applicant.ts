// Our reply to someone who applied, as an email (lib/applications/write.ts enqueues it). It reads like a reply to a client
// and quotes what they wrote. An application deleted in the meantime sends nothing. What fails is kept without Resend's own
// words, which can repeat the address.
import { eq } from "drizzle-orm";
import { Effect } from "effect";
import { readReply } from "@/lib/applications/write";
import { Db } from "@/lib/db/db";
import { application, crew } from "@/lib/db/schema";
import { answersTo } from "./reply-to";
import Reply from "./emails/reply";
import { sendLetter } from "./letter";
import { authOrigins } from "@/lib/auth/auth";
import { REPLY_TO_ME, signOf } from "./sign";
import { JobFailed, type Job } from "./outbox";

export const runApplicantReply = Effect.fn("applicant")(function* (job: Job) {
  const { use } = yield* Db;
  const { applicationId, crewId, body } = readReply(job.payload);
  if (!Number.isInteger(applicationId)) return yield* new JobFailed({ message: "no applicationId in the payload", retryable: false });
  const row = yield* use(async (db) => {
    const [a] = await db.select().from(application).where(eq(application.id, applicationId));
    const [from] = await db.select({ name: crew.name, email: crew.email }).from(crew).where(eq(crew.id, crewId));
    const base = authOrigins().baseURL;
    return a && from ? { a, name: from.name, base, replyTo: await answersTo(db, from.email), sign: await signOf(db, base, crewId, REPLY_TO_ME) } : null;
  }).pipe(Effect.mapError(() => new JobFailed({ message: "database: could not read the application", retryable: true })));
  if (!row) return; // deleted
  const { a, name, replyTo, base, sign } = row;
  if (!replyTo) return yield* new JobFailed({ message: `${name} has no address for the answer to go to`, retryable: false });
  yield* sendLetter({ from: name, replyTo, to: a.email, subject: "Your application", body: Reply({ base, body, about: "Your application", sign, wrote: { details: a.body, at: a.at }, proposalUrl: null }), key: job.key }).pipe(
    Effect.mapError((e) => new JobFailed({ message: /^Resend \d+/.exec(e.message)?.[0] ?? (e.message.startsWith("RESEND_API_KEY") ? e.message : "the email could not be sent"), retryable: e.retryable })),
  );
});
