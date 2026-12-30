// The two emails a referrer gets from us, each because someone in the crew pressed for it (lib/referrals/write.ts): what
// they've earned and how they'd like it (`referral-share:<audit id>`), and that a payout has gone (`payout:<id>`).
import { eq } from "drizzle-orm";
import { Effect } from "effect";
import { Db, type Database } from "@/lib/db/db";
import { audit, crew, payout, referrer } from "@/lib/db/schema";
import { istDate } from "@/lib/platform/format";
import { readLedgers } from "@/lib/referrals/load";
import { earned, linkText, owedTo, paidOut } from "@/lib/referrals/share";
import ReferralPaidEmail, { referralPaidSubject } from "./emails/referral-paid";
import ReferralShareEmail, { referralShareSubject } from "./emails/referral-share";
import { sendLetter } from "./letter";
import { JobFailed, type Job } from "./outbox";
import { answersTo } from "./reply-to";
import { authOrigins } from "@/lib/auth/auth";
import { signOf } from "./sign";

const unread = (e: { cause: unknown }) => new JobFailed({ message: `database: ${String(e.cause)}`, retryable: true });

/** Who it is from and to, and their sums as they are now. */
async function around(db: Database, referrerId: string, crewId: string) {
  const [r] = await db.select().from(referrer).where(eq(referrer.id, referrerId));
  const [me] = await db.select({ name: crew.name, email: crew.email }).from(crew).where(eq(crew.id, crewId));
  if (!r || !me) return null;
  const base = authOrigins().baseURL;
  return { r, to: r.email, from: me.name, base, sign: await signOf(db, base, crewId, "Something here looks wrong? Reply and I'll check it."), replyTo: await answersTo(db, me.email), ledger: (await readLedgers(db, istDate(new Date()))).of(referrerId) };
}

export const runReferralShare = Effect.fn("referral-share")(function* (job: Job, now: Date) {
  const { use } = yield* Db;
  const { referrerId, crewId, auditId } = job.payload;
  if (typeof referrerId !== "string" || typeof crewId !== "string") return yield* new JobFailed({ message: "no referrerId or crewId in the payload", retryable: false });
  const found = yield* use((db) => around(db, referrerId, crewId)).pipe(Effect.mapError(unread));
  if (!found?.to || !found.replyTo) return yield* new JobFailed({ message: `${found?.to ? crewId : referrerId} has no email address`, retryable: false });
  const { r, to, from, replyTo, ledger, base, sign } = found;
  const owedPaise = owedTo(ledger);
  if (owedPaise <= 0) {
    // paid since it was asked for, so take back that they were told; after a failed try it may have reached them
    if (job.attempts === 0) yield* use((db) => db.insert(audit).values({ crewId, projectId: null, action: "undo tell referrer", before: {}, after: { referrerId, auditId }, at: now })).pipe(Effect.mapError(unread));
    return;
  }
  // newest first, as many as what they're owed comes from
  const paid = ledger.workings.filter((w) => w.paidIso && w.sharePaise > 0).sort((a, b) => (b.paidIso ?? "").localeCompare(a.paidIso ?? ""));
  let covered = 0;
  const recent = paid.filter((w) => {
    if (covered >= owedPaise) return false;
    covered += w.sharePaise;
    return true;
  });
  const props = { base, name: r.name, workings: recent, owedPaise, earnedPaise: earned(ledger), paidPaise: paidOut(ledger), credit: r.clientId !== null, link: r.endedAt ? null : linkText(r.id), sign };
  yield* sendLetter({ from, replyTo, to, subject: referralShareSubject(props), body: ReferralShareEmail(props), key: job.key });
});

export const runPayout = Effect.fn("payout")(function* (job: Job) {
  const { use } = yield* Db;
  const id = Number(job.payload.payoutId);
  if (!Number.isInteger(id)) return yield* new JobFailed({ message: "no payoutId in the payload", retryable: false });
  const row = yield* use(async (db) => {
    const [p] = await db.select().from(payout).where(eq(payout.id, id));
    return p ? { p, found: await around(db, p.referrerId, p.recordedBy) } : null;
  }).pipe(Effect.mapError(unread));
  if (!row) return; // undone
  const { p, found } = row;
  if (!found?.to || !found.replyTo) return yield* new JobFailed({ message: `${found?.to ? p.recordedBy : p.referrerId} has no email address`, retryable: false });
  const { r, to, from, replyTo, ledger, base, sign } = found;
  const props = { base, name: r.name, paise: p.paise, method: p.method, reference: p.reference, onIso: p.paidOn, earnedPaise: earned(ledger), beforePaise: paidOut(ledger) - p.paise, owedPaise: Math.max(0, owedTo(ledger)), link: r.endedAt ? null : linkText(r.id), sign: { ...sign, note: "Reply to this email and it comes straight to me." } };
  yield* sendLetter({ from, replyTo, to, subject: referralPaidSubject(props), body: ReferralPaidEmail(props), key: job.key });
});
