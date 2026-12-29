// The database tests' setup: a fresh database in the local Postgres container per run (lib/db/local.ts),
// migrated like production, a fake Resend the tests control, and an Effect runtime over both. `pnpm test:db`
// needs Docker running; it starts the container if it isn't.
import { createServer, type Server } from "node:http";
import { Effect, Layer, ManagedRuntime } from "effect";
import { Db } from "@/lib/db/db";
import { createLocalDatabase, dropLocalDatabase, localUrl, startLocal } from "@/lib/db/local";
import { migrateDatabase } from "@/lib/db/migrate";
import { Mailer } from "@/lib/jobs/mail";

export type Sent = { from: string; to: string[]; cc?: string[]; reply_to?: string; subject: string; text: string; attachments?: { filename: string; content: string }[]; headers?: Record<string, string>; idempotencyKey: string };

export async function startHarness() {
  // no test reaches a real site for a project's icon (lib/icons/fetch.ts); choose.test.ts turns it back on to see the job queued
  process.env.BLANK_ICON_FETCH = "off";
  startLocal();
  const name = `test_${process.pid}_${Date.now()}`;
  createLocalDatabase(name);
  await migrateDatabase(localUrl(name));

  /** What the fake Resend answers next, in order; then 200. */
  const answers: number[] = [];
  /** Every email it accepted. */
  const sent: Sent[] = [];
  const resend: Server = createServer((req, res) => {
    let body = "";
    req.on("data", (c: Buffer) => (body += c.toString()));
    req.on("end", () => {
      const status = answers.shift() ?? 200;
      if (status === 200) {
        const email = JSON.parse(body) as Omit<Sent, "idempotencyKey">;
        sent.push({ ...email, idempotencyKey: String(req.headers["idempotency-key"]) });
      }
      res.writeHead(status, { "content-type": "application/json" }).end("{}");
    });
  });
  await new Promise<void>((resolve) => resend.listen(0, "127.0.0.1", resolve));
  const address = resend.address();
  process.env.RESEND_API_KEY = "re_test";
  process.env.RESEND_URL = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;

  const runtime = ManagedRuntime.make(Layer.mergeAll(Db.fromUrl(localUrl(name)), Mailer.layer));
  return {
    answers,
    sent,
    run: <A, E>(effect: Effect.Effect<A, E, Db | Mailer>) => runtime.runPromise(effect),
    /** the Drizzle handle, for checking rows directly */
    db: () =>
      runtime.runPromise(
        Effect.gen(function* () {
          return (yield* Db).drizzle;
        }),
      ),
    stop: async () => {
      await runtime.dispose();
      resend.close();
      dropLocalDatabase(name);
    },
  };
}
