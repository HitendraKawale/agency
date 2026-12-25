// An email from one of us to a client: a reply (./reply.ts), a proposal (./proposal.ts), an invoice (./invoice.ts) or a
// receipt (./receipt.ts), or a broadcast (./broadcast.ts), which has `headers` of its own. It comes from "<name> at Blank", and an answer goes to that crew member's own address.
import { Effect } from "effect";
import type { ReactElement } from "react";
import { plainTextSelectors, render } from "react-email";
import { Mailer, type Email } from "./mail";
import { JobFailed } from "./outbox";

const ADDRESS = "requests@blankinterfaces.com";

/** Send `body` as HTML and plain text; `key` is the outbox job's, so a retry never sends it twice. */
export const sendLetter = Effect.fn("sendLetter")(function* (letter: { from: string; replyTo: string; to: string; cc?: string[]; subject: string; body: ReactElement; attachments?: Email["attachments"]; headers?: Email["headers"]; key: string }) {
  const mailer = yield* Mailer;
  const { from, replyTo, to, cc, subject, body, attachments, headers, key } = letter;
  const [html, text] = yield* Effect.tryPromise({
    try: () => Promise.all([render(body), render(body, { plainText: true, htmlToTextOptions: { selectors: plainTextSelectors } })]),
    catch: (e) => new JobFailed({ message: `render: ${String(e)}`, retryable: false }),
  });
  yield* mailer
    .send({ from: `${from} at Blank <${ADDRESS}>`, to: [to], ...(cc?.length && { cc }), reply_to: replyTo, subject, html, text, ...(attachments && { attachments }), ...(headers && { headers }) }, key)
    .pipe(Effect.mapError((e) => new JobFailed({ message: e.message, retryable: e.retryable })));
});
