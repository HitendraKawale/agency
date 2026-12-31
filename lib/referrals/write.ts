// Everything the crew does about referrers, each as one transaction: add, edit and end one, tag a project to one, note what
// an invoice cost us outside, record what we paid them, and email them what they've earned. What they're owed is worked
// out here again under the referrer's lock, so the same money can't be paid out twice.
import { and, asc, desc, eq, inArray, isNull, like, notExists, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Effect } from "effect";
import { activity, audit, client, crew, invoice, outbox, outsideCost, payout, project, referralCut, referralInvite, referrer, referrerLink } from "@/lib/db/schema";
import { enqueue, reviveJob, stopJob, UNDO_MS } from "@/lib/jobs/outbox";
import { formatRupees, istDate } from "@/lib/platform/format";
import type { Editor } from "@/lib/projects/edit";
import { lockProject, refused, secondsSince, transact, type Outcome } from "@/lib/projects/transact";
import { slug, type Tx } from "@/lib/requests/save";
import { clientsOfPicks, creditsOf, linkPicks, lockClients, mark, oneAtATime, putCut, unmark } from "./credit";
import { wrongReferrer, type ReferrerDetails } from "./details";
import { payoutKey, readLedgers, readProjects, shareKey, sqlShareKey } from "./load";
import { makeLink } from "./join";
import { earned, isCut, owedTo, payoutMethods, type PayoutMethod, type Picked } from "./share";

type Referrer = typeof referrer.$inferSelect;

async function lockReferrer(tx: Tx, id: string): Promise<Referrer | null> {
  const [r] = await tx.select().from(referrer).where(eq(referrer.id, id)).for("update");
  return r ?? null;
}

/** Whoever last did something about this referrer, for a write that lost to theirs. */
async function lastWrite(tx: Tx, referrerId: string, now: Date) {
  const about = sql`(${audit.after}->>'referrerId' = ${referrerId} or ${audit.before}->>'referrerId' = ${referrerId})`;
  const [last] = await tx.select({ name: crew.name, at: audit.at }).from(audit).innerJoin(crew, eq(crew.id, audit.crewId)).where(about).orderBy(desc(audit.id)).limit(1);
  return { kind: "stale" as const, by: last?.name ?? null, secondsAgo: last ? secondsSince(last.at, now) : null };
}

const tidy = (d: ReferrerDetails): ReferrerDetails => ({ ...d, name: d.name.trim(), email: d.email.trim(), note: d.note.trim() });
const stored = (d: ReferrerDetails) => ({ name: d.name, email: d.email || null, clientId: d.clientId, takes: d.takes, note: d.note });
const detailsOf = (r: Referrer): ReferrerDetails => ({ name: r.name, email: r.email ?? "", clientId: r.clientId, takes: r.takes, note: r.note });

/** Whether a project's client is this referrer, picked as their client or known by the same email. The project's row has `client` joined. */
const isTheirs = (r: Pick<Referrer, "clientId" | "email">) =>
  or(r.clientId ? eq(project.clientId, r.clientId) : undefined, r.email ? sql`lower(${client.contactEmail}) = lower(${r.email})` : undefined);

/** Why `d` can't be saved as `self` (null for a new one), or null when it can. */
async function clash(tx: Tx, d: ReferrerDetails, self: string | null): Promise<string | null> {
  const wrong = wrongReferrer(d);
  if (wrong) return wrong;
  if (d.clientId) {
    const [c] = await tx.select({ id: client.id }).from(client).where(eq(client.id, d.clientId));
    if (!c) return `no client ${d.clientId}`;
  }
  const same = or(d.email ? sql`lower(${referrer.email}) = lower(${d.email})` : undefined, d.clientId ? eq(referrer.clientId, d.clientId) : undefined);
  const taken = same ? await tx.select({ id: referrer.id }).from(referrer).where(same) : [];
  return taken.some((r) => r.id !== self) ? "they are a referrer already" : null;
}

/** Make a referrer and their link. The link is their name, and never changes: it may be printed somewhere. */
export async function insertReferrer(tx: Tx, d: ReferrerDetails, by: string | null, now: Date) {
  const base = slug(d.name) || "friend";
  // nor one that was deleted: an old link or a 90-day cookie would credit the new person for the old one's work
  const gone = await tx.select({ id: sql<string>`${audit.after}->>'referrerId'` }).from(audit).where(eq(audit.action, "delete referrer"));
  const live = await tx.select({ id: referrer.id }).from(referrer).where(or(eq(referrer.id, base), like(referrer.id, `${base}-%`)));
  const taken = new Set([...live, ...gone].map((r) => r.id));
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  await tx.insert(referrer).values({ id, ...stored(d), createdBy: by, createdAt: now });
  return id;
}

export const addReferrer = Effect.fn("addReferrer")(function* (input: { details: ReferrerDetails; by: Editor; now?: Date }) {
  const { by } = input;
  const details = tidy(input.details);
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ id: string }>> => {
    await oneAtATime(tx);
    const wrong = await clash(tx, details, null);
    if (wrong) return refused(wrong);
    const id = await insertReferrer(tx, details, by.id, now);
    await tx.insert(audit).values({ crewId: by.id, projectId: null, action: "add referrer", before: {}, after: { referrerId: id, ...details }, at: now });
    return { kind: "done", id };
  });
});

/**
 * Add someone by name, with what they've brought and their cut of each, and the link they join with. Their email, card and photo are
 * theirs to give (./join.ts).
 */
export const startReferrer = Effect.fn("startReferrer")(function* (input: { name: string; picks: readonly (Picked & { pct: number })[]; past: boolean; by: Editor; now?: Date }) {
  const { picks, past, by, now = new Date() } = input;
  const details: ReferrerDetails = { name: input.name.trim(), email: "", clientId: null, takes: "upi", note: "" };
  return yield* transact(async (tx): Promise<Outcome<{ id: string; linkId: number; expiresAt: Date }>> => {
    const wrong = wrongReferrer(details);
    if (wrong) return refused(wrong);
    if (picks.some((p) => !isCut(p.pct))) return refused("A cut is a whole percentage from 0 to 100.");
    await lockClients(tx, await clientsOfPicks(tx, picks));
    await oneAtATime(tx);
    const id = await insertReferrer(tx, details, by.id, now);
    const linked = await linkPicks(tx, { id, name: details.name, email: null, clientId: null }, picks, past, by, now);
    // nothing of it stays: a refusal alone wouldn't take the new referrer back
    if ("refused" in linked) {
      await tx.delete(referrer).where(eq(referrer.id, id));
      return refused(linked.refused);
    }
    // a client's cut is the cut of everything they have asked for so far
    for (const p of picks) {
      const theirs = p.kind === "project" ? [p.id] : (await readProjects(tx, p.id)).map((x) => x.p.id);
      for (const projectId of theirs) await putCut(tx, { referrerId: id, projectId, pct: p.pct, fromOn: null }, by, now);
    }
    await tx.insert(audit).values({ crewId: by.id, projectId: null, action: "add referrer", before: {}, after: { referrerId: id, ...details }, at: now });
    return { kind: "done", id, ...(await makeLink(tx, id, by, now)) };
  });
});

/**
 * The referrer a client is, made if they aren't one yet: a handover gives every client a link. Theirs comes as credit until
 * someone changes it. Null when theirs was ended, so nobody is sent a link that does nothing. Call it in the
 * transaction that needs the link; `by` is null when nobody in the crew pressed anything.
 */
export async function ensureReferrerFor(tx: Tx, clientId: string, by: Editor | null, now: Date = new Date()): Promise<{ id: string } | null> {
  await oneAtATime(tx);
  const [c] = await tx.select().from(client).where(eq(client.id, clientId));
  if (!c) return null;
  const same = or(eq(referrer.clientId, clientId), c.contactEmail ? sql`lower(${referrer.email}) = lower(${c.contactEmail})` : undefined);
  const known = await tx.select({ id: referrer.id, clientId: referrer.clientId, endedAt: referrer.endedAt }).from(referrer).where(same);
  const theirs = known.find((r) => r.clientId === clientId) ?? known[0];
  if (theirs) return theirs.endedAt ? null : { id: theirs.id };
  const details: ReferrerDetails = { name: c.contactName, email: c.contactEmail ?? "", clientId, takes: "credit", note: "" };
  const id = await insertReferrer(tx, details, by?.id ?? null, now);
  if (by) await tx.insert(audit).values({ crewId: by.id, projectId: null, action: "add referrer", before: {}, after: { referrerId: id, ...details }, at: now });
  return { id };
}

const sameDetails = (a: ReferrerDetails, b: ReferrerDetails) => a.name === b.name && a.email === b.email && a.clientId === b.clientId && a.takes === b.takes && a.note === b.note;

/** `from` is what the person was looking at; if it has changed since, nothing is written. */
export const editReferrer = Effect.fn("editReferrer")(function* (input: { id: string; from: ReferrerDetails; to: ReferrerDetails; by: Editor; now?: Date }) {
  const { id, from, by } = input;
  const to = tidy(input.to);
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    await oneAtATime(tx);
    const r = await lockReferrer(tx, id);
    if (!r) return refused(`no referrer ${id}`);
    const before = detailsOf(r);
    if (!sameDetails(before, tidy(from))) return lastWrite(tx, id, now);
    if (sameDetails(before, to)) return { kind: "done" };
    const wrong = await clash(tx, to, id);
    if (wrong) return refused(wrong);
    const theirs = to.clientId !== before.clientId || to.email !== before.email ? isTheirs(to) : undefined;
    if (theirs) {
      const [own] = await tx.select({ id: project.id }).from(project).innerJoin(client, eq(client.id, project.clientId)).where(and(eq(project.referrerId, id), theirs)).limit(1);
      if (own) return refused(`${own.id} is tagged to them, and nobody refers themselves`);
    }
    await tx.update(referrer).set(stored(to)).where(eq(referrer.id, id));
    // clearing the email later must not bring an old joining link back
    if (to.email) await tx.update(referrerLink).set({ revokedAt: now }).where(and(eq(referrerLink.referrerId, id), isNull(referrerLink.usedAt), isNull(referrerLink.revokedAt)));
    await tx.insert(audit).values({ crewId: by.id, projectId: null, action: "edit referrer", before, after: { referrerId: id, ...to }, at: now });
    return { kind: "done" };
  });
});

/** End one, or start them again. Their link stops, and nothing new can be tagged to them; the clients they brought still count. */
export const endReferrer = Effect.fn("endReferrer")(function* (input: { id: string; ended: boolean; by: Editor; now?: Date }) {
  const { id, ended, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const r = await lockReferrer(tx, id);
    if (!r) return refused(`no referrer ${id}`);
    if ((r.endedAt !== null) === ended) return { kind: "done" };
    await tx.update(referrer).set({ endedAt: ended ? now : null }).where(eq(referrer.id, id));
    await tx.insert(audit).values({ crewId: by.id, projectId: null, action: ended ? "end referrer" : "reopen referrer", before: { endedAt: r.endedAt?.toISOString() ?? null }, after: { referrerId: id }, at: now });
    return { kind: "done" };
  });
});

/**
 * Delete someone for good. Their projects and clients stay, credited to nobody, and their link's name is never given to
 * anyone else. Refused once a payment to them is on record: end them instead, which keeps it.
 */
export const deleteReferrer = Effect.fn("deleteReferrer")(function* (input: { id: string; by: Editor; now?: Date }) {
  const { id, by, now = new Date() } = input;
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const tagged = () => tx.select().from(project).where(eq(project.referrerId, id)).orderBy(asc(project.id));
    const clientIds = [...new Set((await tagged()).map((p) => p.clientId))];
    await lockClients(tx, clientIds);
    const theirs = await tagged();
    await oneAtATime(tx);
    const r = await lockReferrer(tx, id);
    if (!r) return refused("They've been deleted already.");
    if ((await tagged()).some((p) => !clientIds.includes(p.clientId))) return { kind: "stale", by: null, secondsAgo: null };
    const [paid] = await tx.select({ id: payout.id }).from(payout).where(eq(payout.referrerId, id)).limit(1);
    if (paid) return refused("We have a payment to them on record, so they can be ended but not deleted.");
    const about = sql`${outbox.payload}->>'referrerId' = ${id}`;
    const invites = await tx.select({ id: referralInvite.id }).from(referralInvite).where(eq(referralInvite.invitedBy, id));
    const sending = invites.length ? await tx.select({ id: outbox.id }).from(outbox).where(and(inArray(outbox.key, invites.map((i) => `referral-invite:${i.id}`)), isNull(outbox.doneAt), isNull(outbox.deadAt))) : [];
    if (sending.length) return refused("Someone they invited is being emailed. Try again in a minute.");
    const earnedPaise = earned((await readLedgers(tx, istDate(now))).of(id));
    const before = await creditsOf(tx, clientIds);
    for (const p of theirs) await unmark(tx, p, r.name, by, now);
    // one that followed theirs must not pass to whoever an earlier project is credited to
    const passed = [...(await creditsOf(tx, clientIds))].filter(([projectId, c]) => c.referrerId !== id && before.get(projectId)?.referrerId === id).map(([projectId]) => projectId);
    for (const p of passed.length ? await tx.select().from(project).where(inArray(project.id, passed)) : []) await unmark(tx, p, r.name, by, now);
    await tx.delete(outbox).where(and(inArray(outbox.kind, ["referrer-link", "referral-share", "referral-invite"]), about, isNull(outbox.doneAt)));
    await tx.delete(referralInvite).where(eq(referralInvite.invitedBy, id));
    await tx.update(referralInvite).set({ referrerId: null }).where(eq(referralInvite.referrerId, id));
    await tx.delete(referrerLink).where(eq(referrerLink.referrerId, id));
    await tx.delete(referralCut).where(eq(referralCut.referrerId, id));
    await tx.delete(referrer).where(eq(referrer.id, id));
    await tx.insert(audit).values({ crewId: by.id, projectId: null, action: "delete referrer", before: detailsOf(r), after: { referrerId: id, earnedPaise, projects: [...theirs.map((p) => p.id), ...passed] }, at: now });
    return { kind: "done" };
  });
});

/** Say who brought a project, or that nobody did (`to` null). `from` is who it said when they pressed. */
export const tagProject = Effect.fn("tagProject")(function* (input: { projectId: string; from: string | null; to: string | null; by: Editor; now?: Date }) {
  const { projectId, from, to, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ auditIds: number[] }>> => {
    const p = await lockProject(tx, projectId);
    if (!p) return refused(`no project ${projectId}`);
    if (p.referrerId !== from) {
      const [last] = await tx.select({ name: crew.name, at: audit.at }).from(audit).innerJoin(crew, eq(crew.id, audit.crewId)).where(and(eq(audit.projectId, projectId), eq(audit.action, "refer"))).orderBy(desc(audit.id)).limit(1);
      return { kind: "stale", by: last?.name ?? null, secondsAgo: last ? secondsSince(last.at, now) : null };
    }
    if (from === to) return { kind: "done", auditIds: [] };
    const was = from ? await lockReferrer(tx, from) : null;
    const next = to ? await lockReferrer(tx, to) : null;
    if (to && (!next || next.endedAt)) return refused(`${to} isn't a referrer now`);
    const theirs = next ? isTheirs(next) : undefined;
    if (theirs) {
      const [own] = await tx.select({ id: project.id }).from(project).innerJoin(client, eq(client.id, project.clientId)).where(and(eq(project.id, projectId), theirs));
      if (own) return refused("nobody refers themselves");
    }
    // it may be theirs already, by following an earlier one: what it earned stays
    const held = next && (await creditsOf(tx, [p.clientId])).get(p.id);
    const auditId = next
      ? await mark(tx, p, { referrerId: next.id, referrer: next.name, referralScope: "client", creditedFrom: held && held.referrerId === next.id ? held.from : istDate(now) }, `${by.name} linked it to ${next.name}`, by, now)
      : await unmark(tx, p, was?.name ?? "the referrer", by, now);
    return { kind: "done", auditIds: [auditId] };
  });
});

export const MAX_COST_LABEL = 80;
const MAX_PAISE = 1_000_000_000_00;

/** Note what an issued invoice cost us outside: hosting, a licence, a contractor. The client never sees it. */
export const addCost = Effect.fn("addCost")(function* (input: { invoiceId: number; label: string; paise: number; by: Editor; now?: Date }) {
  const { invoiceId, paise, by } = input;
  const label = input.label.trim();
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ costId: number }>> => {
    const [i] = await tx.select({ projectId: invoice.projectId, kind: invoice.kind, number: invoice.number }).from(invoice).where(eq(invoice.id, invoiceId));
    if (!i || i.kind !== "invoice" || !i.number) return refused(`${invoiceId} isn't an issued invoice`);
    if (!label || label.length > MAX_COST_LABEL) return refused(`what it was for, in ${MAX_COST_LABEL} characters`);
    if (!Number.isInteger(paise) || paise <= 0 || paise > MAX_PAISE) return refused(`${paise} isn't an amount`);
    await lockProject(tx, i.projectId);
    const [row] = await tx.insert(outsideCost).values({ invoiceId, label, paise, createdBy: by.id, at: now }).returning({ id: outsideCost.id });
    if (!row) throw new Error("the cost insert returned nothing");
    await tx.insert(activity).values({ projectId: i.projectId, initials: by.initials, text: `${by.name} noted an outside cost of ${formatRupees(paise)} on ${i.number}`, at: now });
    await tx.insert(audit).values({ crewId: by.id, projectId: i.projectId, action: "outside cost", before: {}, after: { costId: row.id, invoiceId, label, paise }, at: now });
    return { kind: "done", costId: row.id };
  });
});

export const removeCost = Effect.fn("removeCost")(function* (input: { costId: number; by: Editor; now?: Date }) {
  const { costId, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const [at] = await tx.select({ projectId: invoice.projectId, number: invoice.number }).from(outsideCost).innerJoin(invoice, eq(invoice.id, outsideCost.invoiceId)).where(eq(outsideCost.id, costId));
    if (!at) return refused(`no cost ${costId}`);
    await lockProject(tx, at.projectId);
    const [gone] = await tx.delete(outsideCost).where(eq(outsideCost.id, costId)).returning();
    if (!gone) return refused(`no cost ${costId}`);
    await tx.insert(activity).values({ projectId: at.projectId, initials: by.initials, text: `${by.name} took an outside cost of ${formatRupees(gone.paise)} off ${at.number}`, at: now });
    await tx.insert(audit).values({ crewId: by.id, projectId: at.projectId, action: "remove outside cost", before: { invoiceId: gone.invoiceId, label: gone.label, paise: gone.paise }, after: { costId }, at: now });
    return { kind: "done" };
  });
});

export type NewPayout = { paise: number; method: PayoutMethod; reference: string; onIso: string };

/** They can answer an email about their money, so someone with an address has to be sending it. */
async function canWrite(tx: Tx, r: Referrer, by: Editor): Promise<string | null> {
  if (!r.email) return `${r.id} has no email address`;
  const [me] = await tx.select({ email: crew.email }).from(crew).where(eq(crew.id, by.id));
  return me?.email ? null : `${by.id} has no address for the answer to go to`;
}

/**
 * Write down what we paid them, after it was paid. Credit is a credit note someone issued on one of their own invoices:
 * this records its number, once, for all of it. `email` tells them 10 seconds later, so Undo can stop it.
 */
export const recordPayout = Effect.fn("recordPayout")(function* (input: { referrerId: string; paid: NewPayout; owedPaise: number; email: boolean; by: Editor; now?: Date }) {
  const { referrerId, paid, owedPaise, email, by } = input;
  const { paise, method, onIso } = paid;
  const reference = paid.reference.trim().slice(0, 60);
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ payoutId: number }>> => {
    const r = await lockReferrer(tx, referrerId);
    if (!r) return refused(`no referrer ${referrerId}`);
    const owed = owedTo((await readLedgers(tx, istDate(now))).of(referrerId));
    if (owed !== owedPaise) return lastWrite(tx, referrerId, now);
    if (!Number.isInteger(paise) || paise <= 0 || paise > owed) return refused(`a payout is up to ${formatRupees(Math.max(0, owed))}`);
    if (!payoutMethods.includes(method)) return refused(`no method ${String(method)}`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(onIso) || Number.isNaN(Date.parse(onIso)) || onIso > istDate(now)) return refused(`${onIso} isn't a day it could have gone`);
    if (method === "credit") {
      const [note] = await tx.select({ paise: invoice.totalPaise, clientId: project.clientId }).from(invoice).innerJoin(project, eq(project.id, invoice.projectId)).where(and(eq(invoice.kind, "credit"), eq(invoice.number, reference)));
      if (!note || !r.clientId || note.clientId !== r.clientId) return refused(`${reference} isn't a credit note of theirs`);
      if (note.paise !== paise) return refused(`${reference} is for another amount`);
      const [used] = await tx.select({ id: payout.id }).from(payout).where(and(eq(payout.method, "credit"), eq(payout.reference, reference)));
      if (used) return refused(`${reference} is a payout already`);
    }
    const cant = email ? await canWrite(tx, r, by) : null;
    if (cant) return refused(cant);
    const [row] = await tx.insert(payout).values({ referrerId, paise, method, reference, paidOn: onIso, recordedBy: by.id, at: now }).returning({ id: payout.id });
    if (!row) throw new Error("the payout insert returned nothing");
    await tx.insert(audit).values({ crewId: by.id, projectId: null, action: "payout", before: {}, after: { referrerId, payoutId: row.id, ...paid, reference }, at: now });
    if (email) await enqueue(tx, { kind: "payout", key: payoutKey(row.id), payload: { payoutId: row.id }, runAfter: new Date(now.getTime() + UNDO_MS) });
    return { kind: "done", payoutId: row.id };
  });
});

/** Take a payout off again. As Undo it is refused once its email has gone; pressed later it works whatever was sent, for one typed wrong. */
export const removePayout = Effect.fn("removePayout")(function* (input: { payoutId: number; undo: boolean; by: Editor; now?: Date }) {
  const { payoutId, undo, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const [at] = await tx.select({ referrerId: payout.referrerId }).from(payout).where(eq(payout.id, payoutId));
    if (at) await lockReferrer(tx, at.referrerId);
    // read again under the lock: someone may have taken it off while we waited
    const [row] = at ? await tx.select().from(payout).where(eq(payout.id, payoutId)) : [];
    if (!row) return refused(`no payout ${payoutId}`);
    const key = payoutKey(payoutId);
    const [job] = await tx.select({ id: outbox.id }).from(outbox).where(eq(outbox.key, key));
    const stopped = await stopJob(tx, key);
    if (undo && job && !stopped) return refused(`payout ${payoutId}'s email has gone`);
    if (!stopped) await tx.delete(outbox).where(and(eq(outbox.key, key), isNull(outbox.doneAt)));
    await tx.delete(payout).where(eq(payout.id, payoutId));
    const { referrerId, paise, method, reference, paidOn } = row;
    await tx.insert(audit).values({ crewId: by.id, projectId: null, action: undo ? "undo payout" : "remove payout", before: { paise, method, reference, onIso: paidOn }, after: { referrerId, payoutId }, at: now });
    return { kind: "done" };
  });
});

/** Whether the email about `owedPaise` would be a second one: the last is still on its way, or said the same today. One that failed or was taken back doesn't count. */
async function toldAlready(tx: Tx, referrerId: string, owedPaise: number, now: Date): Promise<boolean> {
  const undo = alias(audit, "undo");
  const undone = tx.select({ id: undo.id }).from(undo).where(and(eq(undo.action, "undo tell referrer"), sql`${undo.after}->>'auditId' = ${audit.id}::text`));
  const [last] = await tx
    .select({ at: audit.at, after: audit.after, doneAt: outbox.doneAt, deadAt: outbox.deadAt })
    .from(audit)
    .innerJoin(outbox, eq(outbox.key, sqlShareKey))
    .where(and(eq(audit.action, "tell referrer"), sql`${audit.after}->>'referrerId' = ${referrerId}`, notExists(undone)))
    .orderBy(desc(audit.id))
    .limit(1);
  if (!last || last.deadAt) return false;
  return !last.doneAt || (istDate(last.at) === istDate(now) && last.after.owedPaise === owedPaise);
}

/** Email them what they've earned and ask how they'd like it, 10 seconds from now. */
export const tellReferrer = Effect.fn("tellReferrer")(function* (input: { referrerId: string; owedPaise: number; by: Editor; now?: Date }) {
  const { referrerId, owedPaise, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ auditId: number }>> => {
    const r = await lockReferrer(tx, referrerId);
    if (!r) return refused(`no referrer ${referrerId}`);
    const owed = owedTo((await readLedgers(tx, istDate(now))).of(referrerId));
    if (owed !== owedPaise) return lastWrite(tx, referrerId, now);
    if (owed <= 0) return refused(`${referrerId} isn't owed anything`);
    if (await toldAlready(tx, referrerId, owedPaise, now)) return lastWrite(tx, referrerId, now);
    const cant = await canWrite(tx, r, by);
    if (cant) return refused(cant);
    const [row] = await tx.insert(audit).values({ crewId: by.id, projectId: null, action: "tell referrer", before: {}, after: { referrerId, owedPaise }, at: now }).returning({ id: audit.id });
    if (!row) throw new Error("the audit insert returned nothing");
    await enqueue(tx, { kind: "referral-share", key: shareKey(row.id), payload: { referrerId, crewId: by.id, auditId: row.id }, runAfter: new Date(now.getTime() + UNDO_MS) });
    return { kind: "done", auditId: row.id };
  });
});

export const untellReferrer = Effect.fn("untellReferrer")(function* (input: { auditId: number; by: Editor; now?: Date }) {
  const { auditId, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const [row] = await tx.select({ after: audit.after }).from(audit).where(and(eq(audit.id, auditId), eq(audit.action, "tell referrer")));
    if (!row || !(await stopJob(tx, shareKey(auditId)))) return refused(`email ${auditId} has gone`);
    await tx.insert(audit).values({ crewId: by.id, projectId: null, action: "undo tell referrer", before: {}, after: { referrerId: row.after.referrerId, auditId }, at: now });
    return { kind: "done" };
  });
});

/** Try a failed email again, to the address as it is now. */
export const resendReferral = Effect.fn("resendReferral")(function* (input: { what: { payoutId: number } | { auditId: number }; by: Editor; now?: Date }) {
  const { what, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const key = "payoutId" in what ? payoutKey(what.payoutId) : shareKey(what.auditId);
    if (!(await reviveJob(tx, key, now))) return refused(`${key} hasn't failed`);
    await tx.insert(audit).values({ crewId: by.id, projectId: null, action: "resend to referrer", before: {}, after: { ...what }, at: now });
    return { kind: "done" };
  });
});
