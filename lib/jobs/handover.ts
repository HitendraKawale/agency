// The two emails at the end of a project, each because someone in the crew pressed for it (lib/handover/write.ts), 10 seconds
// later: the letter with everything that goes with it, and the quote on its own, asked later or as a reminder. Each reads the
// project again first and sends nothing that is no longer true. A project closed since is done, so its emails still go.
import { and, eq, isNotNull } from "drizzle-orm";
import { Effect } from "effect";
import { authOrigins } from "@/lib/auth/auth";
import type { Database } from "@/lib/db/db";
import { client, crew, handover, project } from "@/lib/db/schema";
import { quoteStateOf, readFilesToSend, readLink } from "@/lib/handover/load";
import { istDate } from "@/lib/platform/format";
import { mailIconUrl } from "@/lib/icons/store";
import { readProjectWork } from "@/lib/work/load";
import { HandoverEmail, handoverSubject, QuoteEmail, quoteSubject } from "./emails/handover";
import { sendLetter } from "./letter";
import { JobFailed, UNDO_MS, type Job } from "./outbox";
import { answersTo } from "./reply-to";
import { REPLY_TO_ME, signOf } from "./sign";
import { asked } from "./work";

/** The handover and who to write to, or null when it was taken back or isn't shared any more. `from` is in the crew; without it, whoever sent the letter. */
async function around(db: Database, projectId: string, from: string | null) {
  const [row] = await db
    .select({ h: handover, name: project.name, icon: project.icon, launchedIso: project.launchedOn, contact: client.contactName, to: client.contactEmail })
    .from(handover)
    .innerJoin(project, eq(project.id, handover.projectId))
    .innerJoin(client, eq(client.id, project.clientId))
    .where(and(eq(handover.projectId, projectId), isNotNull(handover.sentAt), isNotNull(project.sharedAt)));
  const crewId = from ?? row?.h.sentBy;
  if (!row || !crewId) return null;
  const [me] = await db.select({ name: crew.name, email: crew.email }).from(crew).where(eq(crew.id, crewId));
  const base = authOrigins().baseURL;
  const [work, replyTo, sign] = await Promise.all([readProjectWork(db, projectId), answersTo(db, me?.email ?? null), signOf(db, base, crewId, REPLY_TO_ME)]);
  return { ...row, from: me?.name ?? "", replyTo, base, sign, iconUrl: row.icon && mailIconUrl(base, row.icon), title: work?.title || row.name, url: `${base}/c/${projectId}/handover` };
}

const text = (v: unknown) => (typeof v === "string" ? v : null);
const bad = new JobFailed({ message: "no project in the payload", retryable: false });
const nobody = (id: string) => new JobFailed({ message: `${id} has no address to write to`, retryable: false });

export const runHandover = Effect.fn("handover")(function* (job: Job, now: Date) {
  const [projectId, sentAt] = [text(job.payload.projectId), text(job.payload.sentAt)];
  if (!projectId || !sentAt) return yield* bad;
  const found = yield* asked(async (db) => {
    const about = await around(db, projectId, null);
    if (!about) return null;
    const [files, link] = await Promise.all([readFilesToSend(db, projectId, new Date(now.getTime() - UNDO_MS)), readLink(db, projectId)]);
    return { ...about, files, link };
  });
  if (!found || found.h.sentAt?.toISOString() !== sentAt) return;
  const { h, from, replyTo, to, contact, title, url, files, link, launchedIso, base, sign, iconUrl } = found;
  if (!to || !replyTo) return yield* nobody(projectId);
  const liveIso = launchedIso && launchedIso <= istDate(now) ? launchedIso : null;
  // a quote asked about since has its own email
  const quote = quoteStateOf(h) === "asked" && h.quoteAskedAt?.toISOString() === sentAt ? { words: h.quote, name: h.quoteName, role: h.quoteRole } : null;
  yield* sendLetter({ from, replyTo, to, projectId, subject: handoverSubject(contact), body: HandoverEmail({ base, contact, title, liveIso, letter: h.letter, docUrl: h.docUrl, files, link, quote, icon: iconUrl, sign, url }), key: job.key });
});

export const runQuote = Effect.fn("quote")(function* (job: Job) {
  const [projectId, crewId, askedAt] = [text(job.payload.projectId), text(job.payload.crewId), text(job.payload.askedAt)];
  if (!projectId || !crewId || !askedAt) return yield* bad;
  const found = yield* asked((db) => around(db, projectId, crewId));
  // answered, changed or taken back since
  if (!found || quoteStateOf(found.h) !== "asked" || found.h.quoteAskedAt?.toISOString() !== askedAt) return;
  const { h, from, replyTo, to, contact, title, url, base, sign } = found;
  if (!to || !replyTo) return yield* nobody(projectId);
  yield* sendLetter({ from, replyTo, to, projectId, subject: quoteSubject, body: QuoteEmail({ base, contact, title, quote: { words: h.quote, name: h.quoteName, role: h.quoteRole }, sign, url }), key: job.key });
});
