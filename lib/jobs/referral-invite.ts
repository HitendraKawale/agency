// `referral-invite:<invite id>`: the crew said yes to someone a referrer invited (lib/referrals/invite.ts), so they get their
// link and a way in to make their card. A yes taken back with Undo deletes the job first, so it never runs for one.
import { eq } from "drizzle-orm";
import { Effect } from "effect";
import { authOrigins } from "@/lib/auth/auth";
import { Db } from "@/lib/db/db";
import { crew, person, referralInvite, referrer } from "@/lib/db/schema";
import { mailPhotoUrl } from "@/lib/people/photo";
import { linkText } from "@/lib/referrals/share";
import ReferralInviteEmail, { referralInviteSubject } from "./emails/referral-invite";
import { sendLetter } from "./letter";
import { JobFailed, type Job } from "./outbox";
import { answersTo } from "./reply-to";
import { blankSign } from "./sign";

export const runReferralInvite = Effect.fn("referral-invite")(function* (job: Job) {
  const { use } = yield* Db;
  const id = Number(job.payload.inviteId);
  if (!Number.isInteger(id)) return yield* new JobFailed({ message: "no inviteId in the payload", retryable: false });
  const base = authOrigins().baseURL;
  const found = yield* use(async (db) => {
    const [i] = await db.select().from(referralInvite).where(eq(referralInvite.id, id));
    if (!i || i.answer !== "yes" || !i.referrerId) return null;
    const [[made], [inviter], [answered]] = await Promise.all([
      db.select().from(referrer).where(eq(referrer.id, i.referrerId)),
      db.select({ name: referrer.name, email: referrer.email }).from(referrer).where(eq(referrer.id, i.invitedBy)),
      i.answeredBy ? db.select({ name: crew.name, email: crew.email }).from(crew).where(eq(crew.id, i.answeredBy)) : Promise.resolve([]),
    ]);
    const [face] = inviter?.email ? await db.select({ photo: person.photo }).from(person).where(eq(person.email, inviter.email.toLowerCase())) : [];
    return made && inviter ? { made, inviter, answered, photo: face?.photo ?? null, replyTo: await answersTo(db, answered?.email ?? null) } : null;
  }).pipe(Effect.mapError((e) => new JobFailed({ message: `database: ${String(e.cause)}`, retryable: true })));
  if (!found) return; // taken back
  const { made, inviter, answered, photo, replyTo } = found;
  if (!made.email || made.endedAt) return;
  if (!replyTo) return yield* new JobFailed({ message: "nobody in the crew has an address for the answer to go to", retryable: false });
  const sign = blankSign(base, answered ? `Reply and it goes to ${answered.name.split(/\s+/)[0]}.` : "Reply and it reaches us.");
  yield* sendLetter({
    from: "Blank",
    replyTo,
    to: made.email,
    subject: referralInviteSubject(inviter.name),
    body: ReferralInviteEmail({ base, name: made.name, email: made.email, by: inviter.name, link: linkText(made.id), photo: photo && mailPhotoUrl(base, photo), sign, url: `${base}/c` }),
    key: job.key,
  });
});
