// One tick: enqueue what is due, then drain the outbox. `/api/jobs/tick` runs it when the realtime Worker's
// minute cron calls, and `pnpm blank tick` runs it by hand.
import { Effect } from "effect";
import { PER_TICK } from "@/lib/broadcasts/audience";
import { nextBroadcast } from "@/lib/broadcasts/lane";
import { diagnose, runChecks, SILENT } from "@/lib/checks/run";
import { runApplicantReply } from "./applicant";
import { runBroadcast, runBroadcastTest } from "./broadcast";
import { runChange } from "./change";
import { runChase, runNudge } from "./chase";
import { runCosts } from "./costs";
import { runDigest } from "./digest";
import { enqueueDue } from "./due";
import { runHandover, runQuote } from "./handover";
import { runInvoice } from "./invoice";
import { drain, type DrainResult } from "./outbox";
import { runProposal } from "./proposal";
import { runReceipt } from "./receipt";
import { runPayout, runReferralShare } from "./referral";
import { runReminder } from "./remind";
import { runReply } from "./reply";
import { runApproval, runMissing, runUpdate, runUpdates } from "./work";

/** Every kind of outbox job, and what runs it. */
export const handlers = { digest: runDigest, reply: runReply, proposal: runProposal, invoice: runInvoice, receipt: runReceipt, payout: runPayout, "referral-share": runReferralShare, applicant: runApplicantReply, broadcast: runBroadcast, "broadcast-test": runBroadcastTest, update: runUpdate, updates: runUpdates, approval: runApproval, need: runMissing, change: runChange, chase: runChase, nudge: runNudge, "invoice-due": runReminder, "invoice-reminder": runReminder, costs: runCosts, handover: runHandover, quote: runQuote };

/** `checks` is there only when the database doesn't answer or refuses writes, which it can't store itself (lib/checks/run.ts). */
export type TickResult = DrainResult & { checks?: string };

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
    const now = at ? () => at : undefined;
    const first = yield* drain(handlers, { budgetMs: options.budgetMs, now });
    // then a few broadcast emails, while nothing else is waiting
    const last = yield* drain(handlers, { limit: PER_TICK, budgetMs: 10_000, now, next: nextBroadcast });
    const both: TickResult = { done: first.done + last.done, retried: first.retried + last.retried, dead: first.dead + last.dead };
    return both;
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
