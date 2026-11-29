// The daily digest: once a day the Worker's cron (worker.ts) emails the project requests saved in the
// last 24 hours to DIGEST_TO, through Resend (blankinterfaces.com is verified there; the key in
// RESEND_API_KEY can only send). The email is the React Email template in emails/digest.tsx, sent as
// HTML with a plain-text copy. A day with no requests sends nothing. The fire time is Resend's
// Idempotency-Key, so a retried fire never sends the same digest twice.
import { Effect, Schedule, Schema } from "effect";
import { plainTextSelectors, render } from "react-email";
import Digest from "./emails/digest";
import type { Stored } from "./requests";

const FROM = "Blank requests <requests@blankinterfaces.com>";
const DIGEST_TO = "hello@aryank.space";

export class MailFailed extends Schema.TaggedError<MailFailed>()("MailFailed", { message: Schema.String }) {}

const day = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

/** Email `requests` (newest first) as the digest for the day ending at `until` (ms). */
export const mailDigest = (key: string, until: number, requests: readonly Stored[]) =>
  Effect.tryPromise({
    try: async () => {
      const n = requests.length;
      const email = Digest({ requests });
      const html = await render(email);
      // link targets left out: the reply buttons' mailto URLs would print in full
      const text = await render(email, {
        plainText: true,
        htmlToTextOptions: { selectors: [...plainTextSelectors, { selector: "a", options: { ignoreHref: true } }] },
      });
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          authorization: `Bearer ${key}`,
          "content-type": "application/json",
          "idempotency-key": `digest-${until}`,
        },
        body: JSON.stringify({
          from: FROM,
          to: [DIGEST_TO],
          subject: `${n} project request${n === 1 ? "" : "s"}, ${day(until)}`,
          html,
          text,
        }),
      });
      if (!res.ok) throw new MailFailed({ message: `Resend ${res.status}: ${(await res.text()).slice(0, 300)}` });
    },
    catch: (e) => (e instanceof MailFailed ? e : new MailFailed({ message: String(e) })),
  }).pipe(Effect.retry({ schedule: Schedule.exponential("2 seconds"), times: 3 }));
