// The daily digest, as an outbox job: every request no digest has included yet and nobody marked spam, newest first, emailed to
// DIGEST_TO as one (emails/digest.tsx), at most DIGEST_ROWS of them in the body. lib/jobs/due.ts enqueues
// one a day at 09:00 in India, keyed by the date. A day with no new requests sends nothing.
//
// Requests are marked mailed only after Resend has the email, and only up to the newest one it showed, so
// a request that arrives while the job runs waits for the next digest.
import { and, count, desc, eq, isNull, lte, sql } from "drizzle-orm";
import { Effect } from "effect";
import { plainTextSelectors, render } from "react-email";
import { authOrigins } from "@/lib/auth/auth";
import { Db } from "@/lib/db/db";
import { crew, request, project } from "@/lib/db/schema";
import { cardUrl } from "./sign";
import Digest from "./emails/digest";
import { Mailer } from "./mail";
import { JobFailed, type Job } from "./outbox";

const FROM = "Blank requests <requests@blankinterfaces.com>";
const DIGEST_TO = "hello@aryank.space";
export const DIGEST_ROWS = 50;

/** not in a digest yet, and neither spam nor deleted (put back, it goes in the next one) */
const unmailed = and(isNull(request.mailedAt), isNull(request.spamAt), sql`not exists (select 1 from ${project} where ${project.id} = ${request.projectId} and ${project.deletedAt} is not null)`);

const day = (at: Date) => at.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

export const runDigest = Effect.fn("digest")(function* (job: Job) {
  const { use } = yield* Db;
  const mailer = yield* Mailer;

  const { shown, total, reader } = yield* use(async (db) => {
    const shown = await db
      .select({
        id: request.id,
        at: request.at,
        name: request.name,
        email: request.email,
        company: request.company,
        details: request.details,
        country: request.country,
      })
      .from(request)
      .where(unmailed)
      .orderBy(desc(request.id))
      .limit(DIGEST_ROWS);
    const [all] = await db.select({ n: count() }).from(request).where(unmailed);
    const [reader] = await db.select({ name: crew.name, card: crew.card }).from(crew).where(eq(crew.email, DIGEST_TO));
    return { shown, total: all?.n ?? 0, reader };
  }).pipe(Effect.mapError((e) => new JobFailed({ message: `database: ${String(e.cause)}`, retryable: true })));
  const last = shown[0]?.id;
  if (last === undefined) return;

  const base = authOrigins().baseURL;
  const email = Digest({ base, requests: shown, total, reader: reader ? { name: reader.name, card: cardUrl(base, reader.card) } : null });
  const [html, text] = yield* Effect.tryPromise({
    try: () =>
      Promise.all([
        render(email),
        // link targets left out: the reply buttons' mailto URLs would print in full
        render(email, {
          plainText: true,
          htmlToTextOptions: { selectors: [...plainTextSelectors, { selector: "a", options: { ignoreHref: true } }] },
        }),
      ]),
    catch: (e) => new JobFailed({ message: `render: ${String(e)}`, retryable: false }),
  });

  yield* mailer
    .send({ from: FROM, to: [DIGEST_TO], subject: `${total} project request${total === 1 ? "" : "s"}, ${day(job.createdAt)}`, html, text }, job.key)
    .pipe(Effect.mapError((e) => new JobFailed({ message: e.message, retryable: e.retryable })));

  yield* use((db) =>
    db
      .update(request)
      .set({ mailedAt: new Date() })
      .where(and(unmailed, lte(request.id, last))),
  ).pipe(Effect.mapError((e) => new JobFailed({ message: `database: ${String(e.cause)}`, retryable: true })));
});
