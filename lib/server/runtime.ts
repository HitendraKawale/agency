// The one Effect runtime the Next server runs platform code on: the database and the mailer, built once per
// server instance and shared by every request it handles. Route handlers call `run(effect)`.
import { Layer, ManagedRuntime, type Effect } from "effect";
import { Db } from "@/lib/db/db";
import { Mailer } from "@/lib/jobs/mail";

export const AppLayer = Layer.mergeAll(Db.layer, Mailer.layer);
export type AppServices = Layer.Success<typeof AppLayer>;

let runtime: ManagedRuntime.ManagedRuntime<AppServices, unknown> | undefined;

/** Run `effect` on the server's runtime, made on first use (so a build without DATABASE_URL never needs it). */
export const run = <A, E>(effect: Effect.Effect<A, E, AppServices>): Promise<A> => {
  runtime ??= ManagedRuntime.make(AppLayer);
  return runtime.runPromise(effect);
};

/** True when the database is set up here (DATABASE_URL); without it the platform falls back to fixtures. */
export const hasDatabase = () => Boolean(process.env.DATABASE_URL);
