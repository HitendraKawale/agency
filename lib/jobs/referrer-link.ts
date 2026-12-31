// `referrer-link:<link id>:<sent at>`: the crew emailed someone their joining link instead of sending it themselves. The link
// is made again from its row here, so the job never holds it; one that no longer works sends nothing.
import { eq } from "drizzle-orm";
import { Effect } from "effect";
import { authOrigins } from "@/lib/auth/auth";
import { Db } from "@/lib/db/db";
import { crew, referrer, referrerLink } from "@/lib/db/schema";
import { joinPath } from "@/lib/referrals/join";
import { linkText } from "@/lib/referrals/share";
import ReferralInviteEmail, { referralInviteSubject } from "./emails/referral-invite";
import { sendLetter } from "./letter";
import { JobFailed, type Job } from "./outbox";
import { answersTo } from "./reply-to";
import { signOf } from "./sign";

export const runReferrerLink = Effect.fn("referrer-link")(function* (job: Job, now: Date) {
  const { use } = yield* Db;
  const { linkId, to, crewId } = job.payload;
  if (typeof linkId !== "number" || typeof to !== "string" || typeof crewId !== "string") return yield* new JobFailed({ message: "no link, address or crew in the payload", retryable: false });
  const base = authOrigins().baseURL;
  const found = yield* use(async (db) => {
    const [row] = await db.select({ l: referrerLink, r: referrer }).from(referrerLink).innerJoin(referrer, eq(referrer.id, referrerLink.referrerId)).where(eq(referrerLink.id, linkId));
    const [me] = await db.select({ name: crew.name, email: crew.email }).from(crew).where(eq(crew.id, crewId));
    if (!row || !me || row.l.usedAt || row.l.revokedAt || row.l.expiresAt <= now || row.r.email || row.r.endedAt) return null;
    return { r: row.r, me, sign: await signOf(db, base, crewId, "Reply to this email and it comes straight to me."), replyTo: await answersTo(db, me.email) };
  }).pipe(Effect.mapError((e) => new JobFailed({ message: `database: ${String(e.cause)}`, retryable: true })));
  if (!found) return;
  const { r, me, sign, replyTo } = found;
  if (!replyTo) return yield* new JobFailed({ message: "nobody in the crew has an address for the answer to go to", retryable: false });
  yield* sendLetter({ from: me.name, replyTo, to, subject: referralInviteSubject(me.name), body: ReferralInviteEmail({ base, name: r.name, email: to, by: me.name, link: linkText(r.id), photo: null, sign, url: `${base}${joinPath(linkId)}`, joining: true }), key: job.key });
});
