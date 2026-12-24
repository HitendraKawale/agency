// An email from one of us to a client: a reply (./reply.ts) or a proposal (./proposal.ts). It comes from
// "<name> at Blank", and an answer goes to that crew member's own address.
import { Effect } from "effect";
import type { ReactElement } from "react";
import { plainTextSelectors, render } from "react-email";
import { Mailer } from "./mail";
import { JobFailed } from "./outbox";

const ADDRESS = "requests@blankinterfaces.com";

/** Send `body` as HTML and plain text; `key` is the outbox job's, so a retry never sends it twice. */
export const sendLetter = Effect.fn("sendLetter")(function* (letter: { from: string; replyTo: string; to: string; subject: string; body: ReactElement; key: string }) {
  const mailer = yield* Mailer;
  const { from, replyTo, to, subject, body, key } = letter;
  const [html, text] = yield* Effect.tryPromise({
    try: () => Promise.all([render(body), render(body, { plainText: true, htmlToTextOptions: { selectors: plainTextSelectors } })]),
    catch: (e) => new JobFailed({ message: `render: ${String(e)}`, retryable: false }),
  });
  yield* mailer
    .send({ from: `${from} at Blank <${ADDRESS}>`, to: [to], reply_to: replyTo, subject, html, text }, key)
    .pipe(Effect.mapError((e) => new JobFailed({ message: e.message, retryable: e.retryable })));
});
