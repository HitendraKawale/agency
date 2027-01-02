// One tick: enqueue what is due, then drain the outbox. `/api/jobs/tick` runs it when the realtime Worker's cron calls,
// every 15 minutes, if a job is due or 09:00 has come in India (lib/jobs/sleep.ts), and `pnpm blank tick` runs it by hand. What
// someone presses doesn't wait for one: the request that queued it runs `sendSoon` once it has answered
// (lib/server/runtime.ts). Between the two the database can go to sleep, which it does after 5 minutes with nothing asked of it.
import { Effect } from "effect";
import { PER_TICK } from "@/lib/broadcasts/audience";
import { nextBroadcast } from "@/lib/broadcasts/lane";
import { diagnose, runChecks, SILENT } from "@/lib/checks/run";
import { runApplicantReply } from "./applicant";
import { runBroadcast, runBroadcastTest } from "./broadcast";
import { runChange, runReady } from "./change";
import { runChase, runNudge } from "./chase";
import { runAdded } from "./added";
import { runChoose } from "./choose";
import { runIcon } from "./icon";
import { runCosts } from "./costs";
import { runDigest } from "./digest";
import { enqueueDue } from "./due";
import { runHandover, runQuote } from "./handover";
import { runInvoice } from "./invoice";
import { drain, nextDue, type DrainResult } from "./outbox";
import { runBroken, runFixed } from "./problem";
import { runProposal } from "./proposal";
import { runReceipt } from "./receipt";
import { runReceived } from "./received";
import { runPayout, runReferralShare } from "./referral";
import { runReferralInvite } from "./referral-invite";
import { runReferrerLink } from "./referrer-link";
import { runReminder } from "./remind";
import { runReply } from "./reply";
import { runApproval, runMissing, runUpdate, runUpdates } from "./work";

/** Every kind of outbox job, and what runs it. */
export const handlers = { digest: runDigest, received: runReceived, choose: runChoose, icon: runIcon, added: runAdded, reply: runReply, broken: runBroken, fixed: runFixed, proposal: runProposal, invoice: runInvoice, receipt: runReceipt, payout: runPayout, "referral-share": runReferralShare, "referral-invite": runReferralInvite, "referrer-link": runReferrerLink, applicant: runApplicantReply, broadcast: runBroadcast, "broadcast-test": runBroadcastTest, update: runUpdate, updates: runUpdates, approval: runApproval, need: runMissing, change: runChange, ready: runReady, chase: runChase, nudge: runNudge, "invoice-due": runReminder, "invoice-reminder": runReminder, costs: runCosts, handover: runHandover, quote: runQuote };

/** `checks` is there only when the database doesn't answer or refuses writes, which it can't store itself (lib/checks/run.ts). */
export type TickResult = DrainResult & { checks?: string };

/** Run what is due, then a few broadcast emails while nothing else is waiting. */
const drainAll = Effect.fnUntraced(function* ({ budgetMs = 20_000, now }: { budgetMs?: number | undefined; now?: (() => Date) | undefined }) {
  const started = Date.now();
  const first = yield* drain(handlers, { budgetMs, now });
  const last = yield* drain(handlers, { limit: PER_TICK, budgetMs: Math.min(10_000, budgetMs - (Date.now() - started)), now, next: nextBroadcast });
  const both: TickResult = { done: first.done + last.done, retried: first.retried + last.retried, dead: first.dead + last.dead };
  return both;
});

/** How long a request stays to send what it queued: past the 10 seconds of an undo, and inside a function's 60. */
export const STAY_MS = 40_000;

/**
 * Run what is due, wait for whatever comes due within `forMs`, and run that too. An email that can be undone goes as its
 * 10 seconds end, and one that was taken back is no longer there. The next tick finds anything left when the time is up.
 */
export const sendSoon = Effect.fn("sendSoon")(function* (forMs: number = STAY_MS) {
  const until = Date.now() + forMs;
  while (Date.now() < until) {
    const from = new Date();
    const { done, retried, dead } = yield* drainAll({ budgetMs: until - Date.now() });
    if (done + retried + dead > 0) continue;
    // what was due by then and didn't run can't yet, like a broadcast past the day's number, so only what comes after it counts
    const at = yield* nextDue(from);
    if (at === null || at >= until) return;
    // a hair late, so this clock is never before the job's
    yield* Effect.sleep(Math.max(0, at - Date.now()) + 20);
  }
});

/**
 * Run one tick. `at` pretends it is that moment for both steps (the tests and `blank tick --at` use it);
 * without it the drainer reads the clock and stops after `budgetMs`.
 */
export const tick = Effect.fn("tick")(function* (at?: Date, options: { budgetMs?: number } = {}) {
  // first, so a job that is late is seen before it is run; a database that can't store what it found is said here instead
  const { unsaved } = yield* runChecks(at ?? new Date());
  // asked once more, since a check can fail for another reason; past this every query would wait until the Worker hangs up
  if (unsaved === SILENT && (yield* diagnose()) === SILENT) return { done: 0, retried: 0, dead: 0, checks: SILENT } satisfies TickResult;
  const work = Effect.gen(function* () {
    yield* enqueueDue(at ?? new Date());
    return yield* drainAll({ budgetMs: options.budgetMs, now: at ? () => at : undefined });
  });
  return yield* work.pipe(
    // a tick that fails says why, though the checks may not have been due
    Effect.catchTag("DbError", (e) =>
      Effect.gen(function* () {
        const why = unsaved ?? (yield* diagnose());
        if (why === null) return yield* e;
        yield* Effect.logError(`tick: ${why}`, e.cause);
        return { done: 0, retried: 0, dead: 0, checks: why } satisfies TickResult;
      }),
    ),
    Effect.map((result): TickResult => (unsaved === null ? result : { ...result, checks: unsaved })),
  );
});
