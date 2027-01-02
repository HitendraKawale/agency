// `received:<request id>`: tell whoever sent a request from /contact that we have it, at once (lib/requests/save.ts enqueues it
// with the request). It carries the day they hear back by and the link to the request's own page (lib/requests/follow.ts). A
// returning client who is asked which project it is for (./choose.ts) gets that email instead, never both.
//
// The form takes any address, so this must not be a way to send a stranger something: it says none of what was typed but a
// name and a company that read as names, and an address gets at most `PER_DAY` of them a day.
import { and, count, eq, gt, lte, sql } from "drizzle-orm";
import { Effect } from "effect";
import { authOrigins } from "@/lib/auth/auth";
import { Db } from "@/lib/db/db";
import { project, request } from "@/lib/db/schema";
import { firstName, istDate, shortDate } from "@/lib/platform/format";
import { followPath } from "@/lib/requests/link";
import Received, { receivedSubject } from "./emails/received";
import { sendLetter } from "./letter";
import { JobFailed, type Job } from "./outbox";
import { signerOf } from "./reply-to";

export const PER_DAY = 3;

/** `text` when it reads as a person's or a company's name: no address, link, number to call or sentence. Null otherwise. */
export function asName(text: string, max: number): string | null {
  const name = text.trim().replace(/\s+/g, " ");
  const plain = /^[\p{L}\p{M}\d][\p{L}\p{M}\d &'’,.()-]*$/u.test(name) && !/\d{5}|www|https?|\.[\p{L}]{2}/iu.test(name);
  return name && name.length <= max && plain ? name : null;
}

const clock = (at: Date) => at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });

export const runReceived = Effect.fn("received")(function* (job: Job) {
  const { use } = yield* Db;
  const id = Number(job.payload.requestId);
  if (!Number.isInteger(id)) return yield* new JobFailed({ message: "no requestId in the payload", retryable: false });
  const found = yield* use(async (db) => {
    const [row] = await db.select({ r: request, deletedAt: project.deletedAt }).from(request).innerJoin(project, eq(project.id, request.projectId)).where(eq(request.id, id));
    if (!row) return null;
    const dayBefore = new Date(row.r.at.getTime() - 86_400_000);
    const [today] = await db.select({ n: count() }).from(request).where(and(sql`lower(${request.email}) = lower(${row.r.email})`, gt(request.at, dayBefore), lte(request.id, row.r.id)));
    return { ...row, nth: today?.n ?? 1, signer: await signerOf(db, []) };
  }).pipe(Effect.mapError((e) => new JobFailed({ message: `database: ${String(e.cause)}`, retryable: true })));
  // gone, marked spam already, or the address has had enough of these today
  if (!found || found.deletedAt || found.r.spamAt || found.nth > PER_DAY) return;
  const { r, signer } = found;
  // one saved without a day was told nothing, so there is nothing to repeat
  if (!r.answerBy) return;
  if (!signer) return yield* new JobFailed({ message: "nobody in the crew has an address for the answer to go to", retryable: false });

  const base = authOrigins().baseURL;
  const page = followPath(r.id);
  const first = asName(firstName(r.name), 24);
  yield* sendLetter({
    from: "Blank",
    replyTo: signer.replyTo,
    to: r.email,
    subject: receivedSubject(first),
    body: Received({ base, first, company: asName(r.company, 40), email: r.email, sent: `${shortDate(istDate(r.at))}, ${clock(r.at)}`, answerByIso: r.answerBy, url: page && `${base}${page}` }),
    key: job.key,
  });
});
