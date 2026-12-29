// The one Effect runtime the Next server runs platform code on: the database and the mailer, built once per
// server instance and shared by every request it handles. Route handlers call `run(effect)`.
//
// A write that queued an email stays, once the page has its answer, to send it (`sendSoon`, lib/jobs/tick.ts).
import { Effect, Layer, ManagedRuntime } from "effect";
import { after } from "next/server";
import { Db } from "@/lib/db/db";
import { Mailer } from "@/lib/jobs/mail";
import { timesQueued } from "@/lib/jobs/outbox";
import { forgetRest } from "@/lib/jobs/sleep";

export const AppLayer = Layer.mergeAll(Db.layer, Mailer.layer);
export type AppServices = Layer.Success<typeof AppLayer>;

let runtime: ManagedRuntime.ManagedRuntime<AppServices, unknown> | undefined;

/** Run `effect` on the server's runtime, made on first use (so a build without DATABASE_URL never needs it). `stay` false leaves what it queued to the caller. */
export const run = async <A, E>(effect: Effect.Effect<A, E, AppServices>, { stay = true }: { stay?: boolean } = {}): Promise<A> => {
  runtime ??= ManagedRuntime.make(AppLayer);
  const before = timesQueued();
  try {
    return await runtime.runPromise(effect);
  } finally {
    // another request's job counts here too, which only means that two of them look for it
    if (stay && timesQueued() !== before) staySending();
  }
};

/**
 * Once this request has answered, send what is queued and what comes due in the next `forMs`. The tick finds whatever this
 * misses, so it never fails the request. First it takes away the tick's note (lib/jobs/sleep.ts), which doesn't know about
 * the job, so the next tick asks the database; `tick` is the tick itself, whose note is new.
 */
export function staySending(forMs?: number, { tick = false }: { tick?: boolean } = {}): void {
  const send = async () => {
    if (!tick) await forgetRest();
    // loaded here because it brings every email and PDF with it, which most pages never need
    const { sendSoon } = await import("@/lib/jobs/tick");
    await run(
      Effect.gen(function* () {
        // without a key nothing can go, and trying would mark the email as failed: a dev machine keeps it waiting
        if ((yield* Mailer).configured) yield* sendSoon(forMs);
      }).pipe(Effect.catchCause((cause) => Effect.logError("outbox: couldn't send at once, the next tick will", cause))),
      { stay: false },
    );
  };
  try {
    after(send);
  } catch (e) {
    console.error("outbox: nothing to stay on, the next tick will send", e);
  }
}

/** True when the database is set up here (DATABASE_URL); without it the platform falls back to fixtures. */
export const hasDatabase = () => Boolean(process.env.DATABASE_URL);
