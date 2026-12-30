// `choose:<request id>`: a request came in from an address we know, while the "returning" automation is on
// (lib/requests/save.ts enqueues it). It emails that address their open projects to pick from, or Something new
// (./emails/choose.tsx), with a link that works for 7 days (lib/requests/link.ts). Once it has gone, the new project's
// activity says so, so the crew doesn't close it while they decide. A request that was spam, answered or handled by then
// sends nothing.
import { eq } from "drizzle-orm";
import { Effect } from "effect";
import { authOrigins } from "@/lib/auth/auth";
import { Db } from "@/lib/db/db";
import { activity, client, project, request } from "@/lib/db/schema";
import { mailIconUrl } from "@/lib/icons/store";
import { firstName } from "@/lib/platform/format";
import { askedLine, readChoice } from "@/lib/requests/choose";
import { choosePath, chooseToken } from "@/lib/requests/link";
import Choose, { chooseWords } from "./emails/choose";
import { sendLetter } from "./letter";
import { JobFailed, type Job } from "./outbox";
import { signerOf } from "./reply-to";

const clock = (at: Date) => at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });

export const runChoose = Effect.fn("choose")(function* (job: Job, now: Date) {
  const { use } = yield* Db;
  const id = Number(job.payload.requestId);
  if (!Number.isInteger(id)) return yield* new JobFailed({ message: "no requestId in the payload", retryable: false });

  const found = yield* use(async (db) => {
    const [row] = await db
      .select({ r: request, p: project, clientName: client.name })
      .from(request)
      .innerJoin(project, eq(project.id, request.projectId))
      .innerJoin(client, eq(client.id, project.clientId))
      .where(eq(request.id, id));
    if (!row) return null;
    const token = chooseToken(row.r.id, row.r.email, now);
    const choice = await readChoice(db, token, now);
    const signer = await signerOf(db, [row.p.ownerId]);
    return { ...row, token, choice, signer };
  }).pipe(Effect.mapError((e) => new JobFailed({ message: `database: ${String(e.cause)}`, retryable: true })));
  // gone, named, spam, or the crew has it: nothing to ask
  if (!found || found.choice.kind !== "pick") return;
  const { r, p, clientName, token, choice, signer } = found;
  if (!signer) return yield* new JobFailed({ message: "nobody in the crew has an address for the answer to go to", retryable: false });

  const base = authOrigins().baseURL;
  const words = chooseWords(choice.offers.length, choice.offers[0]?.name);
  yield* sendLetter({
    from: "Requests",
    replyTo: signer.replyTo,
    to: r.email,
    subject: words.subject,
    body: Choose({
      base,
      first: choice.first,
      email: r.email,
      client: clientName,
      wrote: r.details,
      at: clock(r.at),
      offers: choice.offers.map((o) => ({ title: o.name, meta: o.fact, icon: mailIconUrl(base, o.icon), href: `${base}${choosePath(token, o.id)}` })),
      fresh: { icon: mailIconUrl(base, null), iconLight: `${base}/email/no-icon-light.png`, href: `${base}${choosePath(token, "new")}` },
      replyName: firstName(signer.from),
    }),
    key: job.key,
  });
  // the email has gone, so a line that fails to write is only logged; the job must not send it again
  yield* use((db) => db.insert(activity).values({ projectId: p.id, initials: "B", text: askedLine(r.name), at: now })).pipe(
    Effect.catchTag("DbError", (e) => Effect.logWarning("choose: the activity line wasn't written", e.cause)),
  );
});
