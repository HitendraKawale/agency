// An email from one of us to a client: a reply (./reply.ts), a proposal (./proposal.ts), an invoice (./invoice.ts) or a
// receipt (./receipt.ts), or a broadcast (./broadcast.ts), which has `headers` of its own. It comes from "<name> at Blank", and an answer goes to that crew member's own address.
// One about a project (`projectId`) copies in everyone the client's contact added to it (lib/projects/people.ts), read as it goes.
import { Effect } from "effect";
import type { ReactElement } from "react";
import { plainTextSelectors, render } from "react-email";
import { Db } from "@/lib/db/db";
import { copiedOn } from "@/lib/projects/people";
import { Mailer, type Email } from "./mail";
import { JobFailed } from "./outbox";

const ADDRESS = "requests@blankinterfaces.com";

/** Send `body` as HTML and plain text; `key` is the outbox job's, so a retry never sends it twice. */
export const sendLetter = Effect.fn("sendLetter")(function* (letter: { from: string; replyTo: string; to: string; cc?: string[]; projectId?: string; subject: string; body: ReactElement; attachments?: Email["attachments"]; headers?: Email["headers"]; key: string }) {
  const mailer = yield* Mailer;
  const { from, replyTo, to, subject, body, attachments, headers, key, projectId } = letter;
  const added = projectId
    ? yield* Effect.gen(function* () {
        const { use } = yield* Db;
        return yield* use((db) => copiedOn(db, projectId, [to, ...(letter.cc ?? [])])).pipe(Effect.mapError(() => new JobFailed({ message: "database: could not read who is on the project", retryable: true })));
      })
    : [];
  const cc = [...(letter.cc ?? []), ...added];
  const [html, text] = yield* Effect.tryPromise({
    try: () => Promise.all([render(body), render(body, { plainText: true, htmlToTextOptions: { selectors: plainTextSelectors } })]),
    catch: (e) => new JobFailed({ message: `render: ${String(e)}`, retryable: false }),
  });
  yield* mailer
    .send({ from: `${from === "Blank" ? "Blank" : `${from} at Blank`} <${ADDRESS}>`, to: [to], ...(cc?.length && { cc }), reply_to: replyTo, subject, html, text, ...(attachments && { attachments }), ...(headers && { headers }) }, key)
    .pipe(Effect.mapError((e) => new JobFailed({ message: e.message, retryable: e.retryable })));
});
