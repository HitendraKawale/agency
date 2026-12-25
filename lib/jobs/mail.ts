// Email through Resend (blankinterfaces.com is verified there; RESEND_API_KEY can only send). One attempt
// per call with a 10 s timeout: the outbox owns retries, so a 429, a 5xx or a network failure comes back
// retryable and anything else (a bad key, a rejected address) doesn't. The outbox job's key goes to Resend
// as the Idempotency-Key, so a job retried after Resend took it doesn't send twice.
import { Config, Context, Effect, Layer, Schema } from "effect";

const TIMEOUT = 10_000;
export const RESEND = "https://api.resend.com";

export class MailFailed extends Schema.TaggedError<MailFailed>()("MailFailed", {
  message: Schema.String,
  retryable: Schema.Boolean,
}) {}

/** Resend's own field names. `reply_to` is where an answer goes when it isn't `from`; an attachment's content is base64. */
export type Email = { from: string; to: string[]; cc?: string[]; reply_to?: string; subject: string; html: string; text: string; attachments?: { filename: string; content: string }[]; headers?: Record<string, string> };

export class Mailer extends Context.Service<
  Mailer,
  {
    /** False without RESEND_API_KEY: nothing can be sent. */
    readonly configured: boolean;
    readonly send: (email: Email, idempotencyKey: string) => Effect.Effect<void, MailFailed>;
  }
>()("blank/jobs/Mailer") {
  static readonly layer = Layer.effect(
    Mailer,
    Effect.gen(function* () {
      const key = yield* Config.String("RESEND_API_KEY").pipe(Config.withDefault(""));
      // only the tests set it, to a server of their own
      const api = yield* Config.String("RESEND_URL").pipe(Config.withDefault(RESEND));

      const send = Effect.fn("Mailer.send")(function* (email: Email, idempotencyKey: string) {
        if (!key) return yield* new MailFailed({ message: "RESEND_API_KEY is not set", retryable: false });
        yield* Effect.tryPromise({
          try: async () => {
            const res = await fetch(`${api}/emails`, {
              method: "POST",
              headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "idempotency-key": idempotencyKey },
              body: JSON.stringify(email),
              signal: AbortSignal.timeout(TIMEOUT),
            });
            if (!res.ok) {
              const message = `Resend ${res.status}: ${(await res.text()).slice(0, 300)}`;
              throw new MailFailed({ message, retryable: res.status === 429 || res.status >= 500 });
            }
          },
          // anything thrown that isn't Resend's answer is the network or the timeout: worth another try
          catch: (e) => (e instanceof MailFailed ? e : new MailFailed({ message: String(e), retryable: true })),
        });
      });

      return Mailer.of({ configured: Boolean(key), send });
    }),
  );
}
