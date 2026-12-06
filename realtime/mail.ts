// The daily digest: once a day the Worker's cron (worker.ts) emails the project requests no digest has
// included yet to DIGEST_TO, through Resend (blankinterfaces.com is verified there; the key in
// RESEND_API_KEY can only send). The email is the React Email template in emails/digest.tsx, sent as
// HTML with a plain-text copy, with at most DIGEST_ROWS requests in it. A day with no requests sends
// nothing. The fire time is Resend's Idempotency-Key, so a retried fire never sends the same digest twice.
//
// Each attempt gives Resend 10 s. A 429, a 5xx or a network failure is tried again up to 3 times, 2, 4
// and 8 s apart, each give or take 20%; any other answer (a bad key, a rejected address) fails at once.
import { Effect, Schedule, Schema } from "effect";
import { plainTextSelectors, render } from "react-email";
import Digest from "./emails/digest";
import type { Stored } from "./requests";

const FROM = "Blank requests <requests@blankinterfaces.com>";
const DIGEST_TO = "hello@aryank.space";
/** The most requests one digest shows; the rest are counted and left to `pnpm requests`. */
export const DIGEST_ROWS = 50;
const TIMEOUT = 10_000;
export const RESEND = "https://api.resend.com";

export class MailFailed extends Schema.TaggedError<MailFailed>()("MailFailed", {
  message: Schema.String,
  retryable: Schema.Boolean,
}) {}

const day = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

/**
 * Email `requests` (newest first, at most DIGEST_ROWS) as the digest sent at `until` (ms); `total` counts
 * every unmailed one. `api` is Resend's address (the tests point it at their own server).
 */
export const mailDigest = (key: string, until: number, requests: readonly Stored[], total: number, api = RESEND) =>
  Effect.gen(function* () {
    const email = Digest({ requests, total });
    const [html, text] = yield* Effect.tryPromise({
      try: () =>
        Promise.all([
          render(email),
          // link targets left out: the reply buttons' mailto URLs would print in full
          render(email, {
            plainText: true,
            htmlToTextOptions: { selectors: [...plainTextSelectors, { selector: "a", options: { ignoreHref: true } }] },
          }),
        ]),
      catch: (e) => new MailFailed({ message: `render: ${String(e)}`, retryable: false }),
    });
    const body = JSON.stringify({
      from: FROM,
      to: [DIGEST_TO],
      subject: `${total} project request${total === 1 ? "" : "s"}, ${day(until)}`,
      html,
      text,
    });

    const send = Effect.tryPromise({
      try: async () => {
        const res = await fetch(`${api}/emails`, {
          method: "POST",
          headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "idempotency-key": `digest-${until}` },
          body,
          signal: AbortSignal.timeout(TIMEOUT),
        });
        if (!res.ok) {
          const message = `Resend ${res.status}: ${(await res.text()).slice(0, 300)}`;
          throw new MailFailed({ message, retryable: res.status === 429 || res.status >= 500 });
        }
      },
      // anything thrown that isn't our own answer is the network or the timeout: worth another try
      catch: (e) => (e instanceof MailFailed ? e : new MailFailed({ message: String(e), retryable: true })),
    });

    yield* send.pipe(
      Effect.retry({ schedule: Schedule.exponential("2 seconds").pipe(Schedule.jittered), times: 3, while: (e) => e.retryable }),
    );
  });
