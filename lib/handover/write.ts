// Everything that happens at the end of a project, each as one transaction with it locked. The crew: keep a draft of the
// letter, send it with the quote it asks about, ask about a quote later, remind them once a day, and keep the list of what we
// delivered. The client: open it, and approve the quote as it is, change it and approve that, or say no.
//
// Only the client approves a quote: nothing the crew does sets `quote_approved_at`, and changing the words clears it. Nothing
// publishes one either.
import { and, desc, eq, gte, inArray, isNull } from "drizzle-orm";
import { Effect } from "effect";
import { isSilent, wake } from "@/lib/chase/wake";
import { activity, audit, crew, deliverable, handover, outbox, project } from "@/lib/db/schema";
import { enqueue, markQueued, reviveJob, stopJob, UNDO_MS } from "@/lib/jobs/outbox";
import { firstName, istDate } from "@/lib/platform/format";
import { lastChange, type Editor } from "@/lib/projects/edit";
import { personOn } from "@/lib/projects/people";
import { lockProject, refused, transact, type Outcome } from "@/lib/projects/transact";
import { ensureReferrerFor } from "@/lib/referrals/write";
import { initials, type Tx } from "@/lib/requests/save";
import { readProjectWork } from "@/lib/work/load";
import { contactOf, stopped } from "@/lib/work/write";
import { fileProblem, handoverProblem, isReady, quoteProblem, webAddress, type FileFields, type HandoverFields, type QuoteFields } from "./handover";
import { askKey, handoverKey, heardToday, quoteJobs, quoteStateOf, remindKey, type HandoverRow } from "./load";

type Project = typeof project.$inferSelect;
type Mine = { projectId: string; by: Editor; now?: Date };

const log = async (tx: Tx, e: { projectId: string; by: Editor; action: string; text?: string; before?: Record<string, unknown>; after: Record<string, unknown>; at: Date }) => {
  if (e.text) await tx.insert(activity).values({ projectId: e.projectId, initials: e.by.initials, text: e.text, at: e.at });
  await tx.insert(audit).values({ crewId: e.by.id, projectId: e.projectId, action: e.action, before: e.before ?? {}, after: e.after, at: e.at });
};

const rowOf = async (tx: Tx, projectId: string): Promise<HandoverRow | null> => (await tx.select().from(handover).where(eq(handover.projectId, projectId)))[0] ?? null;

/** Why `by` can't write to this project's client, or null. The client answers to `by`'s own address, so there has to be one. */
async function cantWrite(tx: Tx, p: Project, email: string | null, by: Editor): Promise<string | null> {
  if (!p.sharedAt || !email) return `${p.id} isn't shared with anyone who could read it`;
  const [me] = await tx.select({ email: crew.email }).from(crew).where(eq(crew.id, by.id));
  return me?.email ? null : `${by.id} has no address for the answer to go to`;
}

const words = (f: QuoteFields) => (f.quote.trim() ? { quote: f.quote.trim(), quoteName: f.quoteName.trim(), quoteRole: f.quoteRole.trim() } : { quote: "", quoteName: "", quoteRole: "" });

/** What Undo puts back when the client had seen a quote. */
const quoteWas = (h: HandoverRow) => ({ quote: h.quote, quoteName: h.quoteName, quoteRole: h.quoteRole, quoteAskedAt: h.quoteAskedAt?.toISOString() ?? null, quoteApprovedAt: h.quoteApprovedAt?.toISOString() ?? null });

/**
 * Keep the handover as a draft, and with `send` give it to the client: emailed 10 seconds later, with their referral link and
 * the quote if there is one. `rev` is null when there was no draft yet. Sending doesn't make the next move theirs: a quote is a
 * favour, and mustn't start the clock on a quiet client.
 */
export const saveHandover = Effect.fn("saveHandover")(function* (input: Mine & { rev: number | null; fields: HandoverFields; send: boolean }) {
  const { projectId, rev, fields, send, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<{ rev: number }>> => {
    const problem = handoverProblem(fields, send);
    if (problem) return refused(problem);
    const p = await lockProject(tx, projectId);
    if (!p) return refused(`no project ${projectId}`);
    const why = stopped(p);
    if (why) return refused(why);
    if (!isReady(await readProjectWork(tx, projectId), p.launchedOn, istDate(now))) return refused(`${projectId} isn't finished`);
    const was = await rowOf(tx, projectId);
    if ((was?.rev ?? null) !== rev) return { kind: "stale", ...(await lastChange(tx, projectId, now)) };
    if (was?.sentAt) return refused(`${projectId}'s handover has gone`);
    const contact = await contactOf(tx, p);
    if (send) {
      const cant = await cantWrite(tx, p, contact.email, by);
      if (cant) return refused(cant);
    }

    const next = rev === null ? 0 : rev + 1;
    const quote = words(fields);
    const set = {
      letter: fields.letter.trim(),
      docUrl: webAddress(fields.docUrl),
      ...quote,
      quoteAskedAt: send && quote.quote ? now : null,
      quoteApprovedAt: null,
      ...(send && { sentAt: now, sentBy: by.id }),
      rev: next,
    };
    await tx.insert(handover).values({ projectId, ...set }).onConflictDoUpdate({ target: handover.projectId, set });
    if (!send) {
      await log(tx, { projectId, by, action: "draft handover", text: was ? undefined : `${by.name} started the handover`, after: { rev: next }, at: now });
      return { kind: "done", rev: next };
    }
    const key = handoverKey(projectId, now);
    await ensureReferrerFor(tx, p.clientId, by, now);
    await tx.update(project).set({ rev: p.rev + 1 }).where(eq(project.id, projectId));
    await log(tx, { projectId, by, action: "send handover", text: `${by.name} sent ${firstName(contact.name)} the handover`, after: { rev: next, key }, at: now });
    await enqueue(tx, { kind: "handover", key, payload: { projectId, sentAt: now.toISOString() }, runAfter: new Date(now.getTime() + UNDO_MS) });
    return { kind: "done", rev: next };
  });
});

/** The handover of `projectId` once it has been sent, with its project locked, for a crew member who was looking at `rev`. A closed project's too: it is done, and its quote may still be waiting. */
async function sentOne(tx: Tx, projectId: string, rev: number, now: Date) {
  const p = await lockProject(tx, projectId);
  if (!p) return refused(`no project ${projectId}`);
  const h = await rowOf(tx, projectId);
  if (!h?.sentAt) return refused(`${projectId} hasn't been handed over`);
  if (h.rev !== rev) return { kind: "stale" as const, ...(await lastChange(tx, projectId, now)) };
  return { kind: "sent" as const, p, h, contact: await contactOf(tx, p) };
}

/** Write or change the quote after the handover has gone, which takes back a yes to the old words. With `ask` the client is emailed 10 seconds later. */
export const saveQuote = Effect.fn("saveQuote")(function* (input: Mine & { rev: number; fields: QuoteFields; ask: boolean }) {
  const { projectId, rev, fields, ask, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<{ rev: number }>> => {
    const problem = quoteProblem(fields);
    if (problem) return refused(problem);
    const found = await sentOne(tx, projectId, rev, now);
    if (found.kind !== "sent") return found;
    const { p, h, contact } = found;
    const cant = ask ? await cantWrite(tx, p, contact.email, by) : null;
    if (cant) return refused(cant);
    const next = rev + 1;
    const key = ask ? askKey(projectId, now) : null;
    await tx.update(handover).set({ ...words(fields), quoteAskedAt: ask ? now : null, quoteApprovedAt: null, rev: next }).where(eq(handover.projectId, projectId));
    await log(tx, { projectId, by, action: ask ? "ask quote" : "draft quote", text: ask ? `${by.name} asked ${firstName(contact.name)} about a quote` : undefined, before: quoteWas(h), after: { rev: next, key }, at: now });
    if (key) await enqueue(tx, { kind: "quote", key, payload: { projectId, crewId: by.id, askedAt: now.toISOString() }, runAfter: new Date(now.getTime() + UNDO_MS) });
    return { kind: "done", rev: next };
  });
});

/** Correct the link to the handover doc after it has gone. The letter itself is what they were sent, so it stays. */
export const saveDoc = Effect.fn("saveDoc")(function* (input: Mine & { rev: number; docUrl: string }) {
  const { projectId, rev, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<{ rev: number }>> => {
    const docUrl = webAddress(input.docUrl);
    if (!docUrl) return refused("that isn't a link");
    const found = await sentOne(tx, projectId, rev, now);
    if (found.kind !== "sent") return found;
    await tx.update(handover).set({ docUrl, rev: rev + 1 }).where(eq(handover.projectId, projectId));
    await log(tx, { projectId, by, action: "handover doc", text: `${by.name} changed the link to the handover doc`, before: { docUrl: found.h.docUrl }, after: { docUrl, rev: rev + 1 }, at: now });
    return { kind: "done", rev: rev + 1 };
  });
});

/** Email the client about the quote again, 10 seconds from now. Once a day, counting the day they were asked, unless that email failed. */
export const remindQuote = Effect.fn("remindQuote")(function* ({ projectId, by, now = new Date() }: Mine) {
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const p = await lockProject(tx, projectId);
    const h = p && (await rowOf(tx, projectId));
    if (!p || !h?.sentAt || !h.quoteAskedAt || quoteStateOf(h) !== "asked") return refused(`${projectId} has no quote waiting`);
    if (await heardToday(tx, h, istDate(now))) return refused(`${projectId}'s client heard about the quote today`);
    const contact = await contactOf(tx, p);
    const cant = await cantWrite(tx, p, contact.email, by);
    if (cant) return refused(cant);
    // the one that failed goes again as it is; otherwise it is a new one, and today's may have failed too
    const failed = (await quoteJobs(tx, projectId, h.quoteAskedAt)).find((j) => j.deadAt);
    const key = failed?.key ?? remindKey(projectId, istDate(now));
    const runAfter = new Date(now.getTime() + UNDO_MS);
    if (!(await reviveJob(tx, key, runAfter))) await enqueue(tx, { kind: "quote", key, payload: { projectId, crewId: by.id, askedAt: h.quoteAskedAt.toISOString() }, runAfter });
    await log(tx, { projectId, by, action: "remind quote", text: `${by.name} reminded ${firstName(contact.name)} about the quote`, after: { rev: h.rev, key }, at: now });
    return { kind: "done" };
  });
});

const when = (v: unknown) => (typeof v === "string" ? new Date(v) : null);
const str = (v: unknown) => (typeof v === "string" ? v : "");

/**
 * The question `h` waits on again, now that a newer one written at `since` has been taken back. An email about it that came due
 * in between went without its words, or not at all, so they go now: by the same job, or in an email of their own when it was
 * the letter that left them out.
 */
async function askAgain(tx: Tx, h: Pick<HandoverRow, "projectId" | "sentAt" | "sentBy">, askedAt: Date, since: Date, now: Date) {
  const missed = (await quoteJobs(tx, h.projectId, askedAt)).filter((j) => j.doneAt && j.doneAt >= since).map((j) => j.key);
  if (missed.length) {
    markQueued();
    await tx.update(outbox).set({ doneAt: null, runAfter: now }).where(inArray(outbox.key, missed));
  }
  if (h.sentAt?.getTime() !== askedAt.getTime()) return;
  const [letter] = await tx.select({ id: outbox.id }).from(outbox).where(and(eq(outbox.key, handoverKey(h.projectId, h.sentAt)), gte(outbox.doneAt, since)));
  if (letter) await enqueue(tx, { kind: "quote", key: askKey(h.projectId, askedAt), payload: { projectId: h.projectId, crewId: h.sentBy, askedAt: askedAt.toISOString() }, runAfter: now });
}

/** Take back `by`'s own last send, question or reminder, before its email goes and the client can see it. */
export const undoHandover = Effect.fn("undoHandover")(function* ({ projectId, by, now = new Date() }: Mine) {
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const p = await lockProject(tx, projectId);
    const h = p && (await rowOf(tx, projectId));
    if (!p || !h) return refused(`${projectId} has no handover`);
    const [mine] = await tx.select().from(audit).where(and(eq(audit.projectId, projectId), eq(audit.crewId, by.id), inArray(audit.action, ["send handover", "ask quote", "remind quote", "undo handover"]))).orderBy(desc(audit.id)).limit(1);
    const key = mine?.after.key;
    if (!mine || mine.action === "undo handover" || typeof key !== "string") return refused(`${by.id} has nothing to take back on ${projectId}`);
    if (h.rev !== mine.after.rev) return { kind: "stale", ...(await lastChange(tx, projectId, now)) };
    if (now.getTime() - mine.at.getTime() >= UNDO_MS || !(await stopJob(tx, key))) return refused("it has gone");

    if (mine.action !== "remind quote") {
      const { before } = mine;
      const had = { quoteAskedAt: when(before.quoteAskedAt), quoteApprovedAt: when(before.quoteApprovedAt) };
      // words they had already seen come back; new ones stay as a draft, so nothing typed is lost
      const old = had.quoteAskedAt ? { quote: str(before.quote), quoteName: str(before.quoteName), quoteRole: str(before.quoteRole) } : {};
      await tx.update(handover).set({ ...old, ...had, ...(mine.action === "send handover" && { sentAt: null, sentBy: null }), rev: h.rev + 1 }).where(eq(handover.projectId, projectId));
      if (mine.action === "ask quote" && had.quoteAskedAt && !had.quoteApprovedAt && str(before.quote)) await askAgain(tx, h, had.quoteAskedAt, mine.at, now);
      if (mine.action === "send handover") await tx.update(project).set({ rev: p.rev + 1 }).where(eq(project.id, projectId));
    }
    await tx.delete(activity).where(and(eq(activity.projectId, projectId), eq(activity.at, mine.at), eq(activity.initials, by.initials)));
    await log(tx, { projectId, by, action: "undo handover", after: { key }, at: now });
    return { kind: "done" };
  });
});

/** Send the letter's email again after it failed. */
export const resendHandover = Effect.fn("resendHandover")(function* ({ projectId, by, now = new Date() }: Mine) {
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const p = await lockProject(tx, projectId);
    const h = p && (await rowOf(tx, projectId));
    if (!h?.sentAt || !(await reviveJob(tx, handoverKey(projectId, h.sentAt), now))) return refused(`${projectId}'s handover hasn't failed`);
    await log(tx, { projectId, by, action: "resend handover", after: { key: handoverKey(projectId, h.sentAt) }, at: now });
    return { kind: "done" };
  });
});

/* ---- What we delivered ---- */

/** What a save did: Undo takes `added` off and puts what `removed` was back. */
export type FileChange = { added: number | null; removed: number | null };

/** Add a file (`fields`), change one (`of` and `fields`, the new one taking its place), or take one off (`of` alone). The client sees it 10 seconds later, and has the old one until then. */
export const saveFile = Effect.fn("saveFile")(function* (input: Mine & { of: number | null; fields: FileFields | null }) {
  const { projectId, of, fields, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<FileChange>> => {
    const problem = fields && fileProblem(fields);
    if (problem) return refused(problem);
    if (!fields && of === null) return refused("nothing to save");
    const p = await lockProject(tx, projectId);
    if (!p) return refused(`no project ${projectId}`);
    const work = await readProjectWork(tx, projectId);
    if (!work && !isReady(work, p.launchedOn, istDate(now))) return refused(`${projectId} isn't signed`);
    if (fields?.phaseId && !work?.phases.some((x) => x.id === fields.phaseId)) return refused(`${projectId} has no phase ${fields.phaseId}`);
    const [was] = of === null ? [] : await tx.update(deliverable).set({ endedAt: now }).where(and(eq(deliverable.id, of), eq(deliverable.projectId, projectId), isNull(deliverable.endedAt))).returning();
    if (of !== null && !was) return { kind: "stale", ...(await lastChange(tx, projectId, now)) };
    const url = fields && webAddress(fields.url);
    const [made] = fields && url ? await tx.insert(deliverable).values({ projectId, phaseId: fields.phaseId, label: fields.label.trim(), url, createdBy: by.id, at: now }).returning() : [];
    const done: FileChange = { added: made?.id ?? null, removed: was?.id ?? null };
    const text = !made ? `${by.name} took ${was?.label} off the files` : was ? `${by.name} changed ${made.label} in the files` : `${by.name} added ${made.label} to the files`;
    await log(tx, { projectId, by, action: "file", text, before: was ? { label: was.label, url: was.url, phaseId: was.phaseId, createdBy: was.createdBy, at: was.at.toISOString() } : {}, after: { ...(made && { label: made.label, url: made.url, phaseId: made.phaseId }), ...done }, at: now });
    return { kind: "done", ...done };
  });
});

/** Take back `by`'s own change to the files before the client can see it. */
export const undoFile = Effect.fn("undoFile")(function* (input: Mine & FileChange) {
  const { projectId, added, removed, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const p = await lockProject(tx, projectId);
    if (!p) return refused(`no project ${projectId}`);
    const rows = await tx.select().from(audit).where(and(eq(audit.projectId, projectId), eq(audit.crewId, by.id), inArray(audit.action, ["file", "undo file"]))).orderBy(desc(audit.id)).limit(20);
    const mine = rows.find((r) => r.after.added === added && r.after.removed === removed);
    if (mine?.action !== "file") return refused(`that isn't ${by.id}'s to take back`);
    if (now.getTime() - mine.at.getTime() >= UNDO_MS) return refused("they can see it now");
    if (added !== null) {
      const gone = await tx.delete(deliverable).where(and(eq(deliverable.id, added), eq(deliverable.projectId, projectId), isNull(deliverable.endedAt))).returning({ id: deliverable.id });
      if (gone.length === 0) return refused(`${added} has been changed since`);
    }
    // only while it is as this save left it
    if (removed !== null) await tx.update(deliverable).set({ endedAt: null }).where(and(eq(deliverable.id, removed), eq(deliverable.projectId, projectId), eq(deliverable.endedAt, mine.at)));
    await tx.delete(activity).where(and(eq(activity.projectId, projectId), eq(activity.at, mine.at), eq(activity.initials, by.initials)));
    await log(tx, { projectId, by, action: "undo file", after: { added, removed }, at: now });
    return { kind: "done" };
  });
});

/* ---- The client ---- */

/** The handover of project `id` when `email` is on it (lib/projects/people.ts) and it is shared with them, once it can't be taken back. Closing the project doesn't close this. `contact` is whoever is answering. */
async function theirs(tx: Tx, id: string, email: string, now: Date) {
  const p = await lockProject(tx, id);
  if (!p?.sharedAt) return refused(`${id} isn't shared`);
  const person = await personOn(tx, id, email);
  if (!person) return refused(`${id} isn't this client's`);
  const contact = { name: person.name, email: person.email };
  const h = await rowOf(tx, id);
  if (!h?.sentAt || now.getTime() - h.sentAt.getTime() < UNDO_MS) return refused(`${id} hasn't been handed over`);
  return { kind: "theirs" as const, p, h, contact };
}

/** They have opened it. Only the first time counts. */
export const openHandover = Effect.fn("openHandover")(function* (input: { projectId: string; email: string; now?: Date }) {
  const { projectId, email, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const found = await theirs(tx, projectId, email, now);
    if (found.kind !== "theirs") return found;
    const { contact } = found;
    const first = await tx.update(handover).set({ openedAt: now }).where(and(eq(handover.projectId, projectId), isNull(handover.openedAt))).returning({ id: handover.projectId });
    if (first.length) await tx.insert(activity).values({ projectId, initials: initials(contact.name), text: `${firstName(contact.name)} opened the handover`, at: now });
    return { kind: "done" };
  });
});

/** The client's answer about the quote: yes to these words, which they may have changed, or no, which deletes them. They can change their mind about a yes. */
export const answerQuote = Effect.fn("answerQuote")(function* (input: { projectId: string; email: string; rev: number; approve: QuoteFields | null; now?: Date }) {
  const { projectId, email, rev, approve, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const problem = approve && quoteProblem(approve);
    if (problem) return refused(problem);
    const found = await theirs(tx, projectId, email, now);
    if (found.kind !== "theirs") return found;
    const { p, h, contact } = found;
    // the words they are answering about have to be the ones that are here
    if (h.rev !== rev) return { kind: "stale", by: null, secondsAgo: null };
    const state = quoteStateOf(h);
    if ((state !== "asked" && state !== "approved") || !h.quoteAskedAt || now.getTime() - h.quoteAskedAt.getTime() < UNDO_MS) return refused(`${projectId} has no quote to answer`);
    const who = firstName(contact.name);
    const next = approve && words(approve);
    const same = next !== null && next.quote === h.quote && next.quoteName === h.quoteName && next.quoteRole === h.quoteRole;
    if (same && state === "approved") return { kind: "done" };
    await tx
      .update(handover)
      .set(next ? { ...next, quoteApprovedAt: now, rev: rev + 1 } : { quote: "", quoteName: "", quoteRole: "", quoteAskedAt: now, quoteApprovedAt: null, rev: rev + 1 })
      .where(eq(handover.projectId, projectId));
    await tx.insert(activity).values({ projectId, initials: initials(contact.name), text: next ? `${who} ${same ? "" : "changed and "}approved the quote` : `${who} said no to the quote`, quote: next?.quote, at: now });
    // one we paused because they went quiet starts again with any answer
    if (await isSilent(tx, p)) await wake(tx, p, contact.name, now);
    return { kind: "done" };
  });
});
