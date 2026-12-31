// Reading handovers out of Postgres, for /admin, the Inbox, the emails and /c. `settled` is for the client: nothing the crew
// can still take back is there yet, and neither is a draft of the letter or of the quote.
import { and, desc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { Database } from "@/lib/db/db";
import { client, crew, deliverable, handover, outbox, project, referrer } from "@/lib/db/schema";
import { istDate } from "@/lib/platform/format";
import { readReplaced, settledRows } from "@/lib/projects/settled";
import type { Takes } from "@/lib/referrals/share";
import type { Mailed } from "@/lib/work/plan";
import type { FileLink, Handover, Quote, QuoteState } from "./handover";

type Reader = Pick<Database, "select">;
export type HandoverRow = typeof handover.$inferSelect;

/** The outbox keys: the letter's, asking about the quote on its own, and a reminder, of which a day allows one. */
export const handoverKey = (projectId: string, sentAt: Date) => `handover:${projectId}:${sentAt.getTime()}`;
export const askKey = (projectId: string, askedAt: Date) => `quote:${projectId}:${askedAt.getTime()}`;
export const remindKey = (projectId: string, todayIso: string) => `quote:${projectId}:${todayIso}`;

/** There is no column for a no: the words are taken out, and `quote_asked_at` is when. */
export function quoteStateOf(h: Pick<HandoverRow, "quote" | "quoteAskedAt" | "quoteApprovedAt">): QuoteState {
  if (h.quote === "") return h.quoteAskedAt ? "declined" : "none";
  if (h.quoteApprovedAt) return "approved";
  return h.quoteAskedAt ? "asked" : "draft";
}

const mailedOf = (job: { doneAt: Date | null; deadAt: Date | null } | undefined): Mailed => (job ? (job.deadAt ? "failed" : job.doneAt ? "sent" : "sending") : null);

/** The emails about the quote as it was last asked, the newest first. */
export const quoteJobs = (db: Reader, projectId: string, askedAt: Date) =>
  db
    .select({ key: outbox.key, doneAt: outbox.doneAt, deadAt: outbox.deadAt })
    .from(outbox)
    .where(and(eq(outbox.kind, "quote"), sql`${outbox.payload}->>'projectId' = ${projectId}`, sql`${outbox.payload}->>'askedAt' = ${askedAt.toISOString()}`))
    .orderBy(desc(outbox.id));

/** Whether they have heard about the quote on `todayIso`, by an email that hasn't failed. */
export async function heardToday(db: Reader, h: HandoverRow, todayIso: string): Promise<boolean> {
  if (!h.quoteAskedAt) return false;
  const jobs = await quoteJobs(db, h.projectId, h.quoteAskedAt);
  if (jobs.some((j) => j.key === remindKey(h.projectId, todayIso) && !j.deadAt)) return true;
  return istDate(h.quoteAskedAt) === todayIso && !jobs.some((j) => j.deadAt);
}

/** A project's handover, or null when there is none for whoever looks. */
export async function readHandover(db: Reader, projectId: string, todayIso: string, settled?: Date): Promise<Handover | null> {
  const [row] = await db.select({ h: handover, name: crew.name, initials: crew.initials }).from(handover).leftJoin(crew, eq(crew.id, handover.sentBy)).where(eq(handover.projectId, projectId));
  if (!row) return null;
  const { h } = row;
  if (settled && !(h.sentAt && h.sentAt <= settled)) return null;
  const state = quoteStateOf(h);
  const hidden = settled && (state === "draft" || (h.quoteAskedAt !== null && h.quoteAskedAt > settled && state === "asked"));
  const on = h.quoteApprovedAt ?? h.quoteAskedAt;
  const [letter] = h.sentAt ? await db.select({ doneAt: outbox.doneAt, deadAt: outbox.deadAt }).from(outbox).where(eq(outbox.key, handoverKey(projectId, h.sentAt))) : [];
  const [about] = h.quoteAskedAt ? await quoteJobs(db, projectId, h.quoteAskedAt) : [];
  const quote: Quote = hidden
    ? { words: "", name: "", role: "", state: "none", onIso: null, mailed: null, today: false }
    : { words: h.quote, name: h.quoteName, role: h.quoteRole, state, onIso: on && istDate(on), mailed: mailedOf(about), today: await heardToday(db, h, todayIso) };
  return {
    letter: h.letter,
    docUrl: h.docUrl,
    sentIso: h.sentAt && istDate(h.sentAt),
    by: row.name && row.initials ? { name: row.name, initials: row.initials } : null,
    openedIso: h.openedAt && istDate(h.openedAt),
    mailed: mailedOf(letter),
    quote,
    rev: h.rev,
  };
}

type FileRow = typeof deliverable.$inferSelect;
const fileLink = ({ id, phaseId, label, url }: FileRow): FileLink => ({ id, phaseId, label, url });
const inOrder = [deliverable.at, deliverable.id];

async function settledFiles(db: Reader, projectId: string, settled: Date) {
  const [rows, replaced] = await Promise.all([db.select().from(deliverable).where(eq(deliverable.projectId, projectId)).orderBy(...inOrder), readReplaced(db, projectId, "file", "removed")]);
  return settledRows(rows, replaced, settled);
}

/** What we delivered, in the order it was added. With `settled`, as the client has it (lib/projects/settled.ts). */
export async function readFiles(db: Reader, projectId: string, settled?: Date): Promise<FileLink[]> {
  if (settled) return (await settledFiles(db, projectId, settled)).map(fileLink);
  return (await db.select().from(deliverable).where(and(eq(deliverable.projectId, projectId), isNull(deliverable.endedAt))).orderBy(...inOrder)).map(fileLink);
}

/** The files for the letter: what the client has at `settled`, but for one being taken off. One being changed goes as they have it. */
export const readFilesToSend = async (db: Reader, projectId: string, settled: Date): Promise<FileLink[]> => (await settledFiles(db, projectId, settled)).filter((f) => !f.takenOff).map(fileLink);

export type Link = { id: string; takes: Takes };

/** The referral link of a project's client: theirs, or the one of the same person by their email. Null when they have none, or it was ended. */
export async function readLink(db: Reader, projectId: string): Promise<Link | null> {
  const rows = await db
    .select({ id: referrer.id, takes: referrer.takes, clientId: referrer.clientId, endedAt: referrer.endedAt })
    .from(project)
    .innerJoin(client, eq(client.id, project.clientId))
    .innerJoin(referrer, or(eq(referrer.clientId, client.id), sql`lower(${referrer.email}) = lower(${client.contactEmail})`))
    .where(eq(project.id, projectId));
  const theirs = rows.find((r) => r.clientId !== null) ?? rows[0];
  if (!theirs || theirs.endedAt) return null;
  return { id: theirs.id, takes: theirs.takes };
}

/** The day each of `projectIds` was handed over; one that wasn't isn't there. */
export async function readHandedOver(db: Reader, projectIds: string[]): Promise<Map<string, string>> {
  if (projectIds.length === 0) return new Map();
  const rows = await db.select({ id: handover.projectId, at: handover.sentAt }).from(handover).where(and(inArray(handover.projectId, projectIds), isNotNull(handover.sentAt)));
  return new Map(rows.flatMap(({ id, at }) => (at ? [[id, istDate(at)] as const] : [])));
}

/** Whether `projectId` was handed over, for closing it. */
export async function wasHandedOver(db: Reader, projectId: string): Promise<boolean> {
  return (await readHandedOver(db, [projectId])).has(projectId);
}
