// One tick: enqueue what is due, then drain the outbox. `/api/jobs/tick` runs it when the realtime Worker's
// minute cron calls, and `pnpm blank tick` runs it by hand.
import { Effect } from "effect";
import { runDigest } from "./digest";
import { enqueueDue } from "./due";
import { runInvoice } from "./invoice";
import { drain } from "./outbox";
import { runProposal } from "./proposal";
import { runReceipt } from "./receipt";
import { runReply } from "./reply";

/** Every kind of outbox job, and what runs it. */
export const handlers = { digest: runDigest, reply: runReply, proposal: runProposal, invoice: runInvoice, receipt: runReceipt };

/**
 * Run one tick. `at` pretends it is that moment for both steps (the tests and `blank tick --at` use it);
 * without it the drainer reads the clock and stops after `budgetMs`.
 */
export const tick = Effect.fn("tick")(function* (at?: Date, options: { budgetMs?: number } = {}) {
  yield* enqueueDue(at ?? new Date());
  return yield* drain(handlers, { budgetMs: options.budgetMs, now: at ? () => at : undefined });
});
