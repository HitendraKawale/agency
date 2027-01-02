// Everything the crew does to an invoice, each as one transaction with its project locked, so a payment can't be billed
// twice and money can't be recorded twice. A draft is edited and deleted freely. Issuing gives it its number, freezes
// what it says, draws the PDF and emails it; there is no undo, because the client has it. From then on a mistake is a
// credit note, and money that comes in is a payment against it.
//
// Whoever writes sends back what they were looking at (the draft's rev, the number, what was owed). If it has changed
// since, nothing is written and the page says so.
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { Effect } from "effect";
import { activity, audit, billing, business, client, crew, invoice, outbox, payment, paymentClaim, project } from "@/lib/db/schema";
import { enqueue, reviveJob, stopJob, UNDO_MS } from "@/lib/jobs/outbox";
import { firstName, formatRupees, istDate } from "@/lib/platform/format";
import { drawInvoice } from "@/lib/platform/pdf/invoice-document";
import type { Editor } from "@/lib/projects/edit";
import { personOn } from "@/lib/projects/people";
import { lockProject, refused, secondsSince, transact, type Outcome } from "@/lib/projects/transact";
import { initials, type Tx } from "@/lib/requests/save";
import { billables } from "./billable";
import { MAX_INVOICE_NOTE, MAX_REASON, type BillingDetails, type BusinessDetails } from "./details";
import { insertDraft } from "./draft";
import { invoiceKey, lastSeq, liveOf, readAgreed, readBilling, readBusiness, readInvoices, receiptKey } from "./load";
import { nextSeq, numberOf, yearOf, type Kind, type SeriesStart } from "./number";
import { factsFor, titleFrom, type InvoiceRecord } from "./record";
import { linesTotal, missingFrom, type InvoiceLine, type SheetFacts } from "./sheet";
import { owed, paymentMethods, type PaymentMethod } from "./status";

type Project = typeof project.$inferSelect;

/** Whoever last did something to this project's invoices, for a write that lost to theirs. */
async function lastWrite(tx: Tx, projectId: string, now: Date) {
  const [last] = await tx.select({ name: crew.name, at: audit.at }).from(audit).innerJoin(crew, eq(crew.id, audit.crewId)).where(eq(audit.projectId, projectId)).orderBy(desc(audit.id)).limit(1);
  return { kind: "stale" as const, by: last?.name ?? null, secondsAgo: last ? secondsSince(last.at, now) : null };
}

/** Invoice `id` and its project, locked, with everything the project's other invoices say. */
async function lockInvoice(tx: Tx, id: number, now: Date): Promise<{ p: Project; inv: InvoiceRecord; all: InvoiceRecord[] } | null> {
  const [row] = await tx.select({ projectId: invoice.projectId }).from(invoice).where(eq(invoice.id, id));
  const p = row && (await lockProject(tx, row.projectId));
  if (!p) return null;
  const all = await readInvoices(tx, istDate(now), p.id);
  const inv = all.find((i) => i.id === id);
  return inv ? { p, inv, all } : null;
}

const log = async (tx: Tx, entry: { projectId: string; by: Editor; text: string; action: string; before?: Record<string, unknown>; after: Record<string, unknown>; at: Date }) => {
  const { projectId, by, text, action, before = {}, after, at } = entry;
  await tx.insert(activity).values({ projectId, initials: by.initials, text, at });
  await tx.insert(audit).values({ crewId: by.id, projectId, action, before, after, at });
};

/** What a new draft bills: a payment in the signed proposal, or lines typed for work agreed outside one. */
export type Bills = { paymentId: string } | { lines: InvoiceLine[] };

export const createDraft = Effect.fn("createDraft")(function* (input: { projectId: string; bills: Bills; poNumber: string; by: Editor; now?: Date }) {
  const { projectId, bills, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ invoiceId: number }>> => {
    const p = await lockProject(tx, projectId);
    if (!p) return refused(`no project ${projectId}`);
    const poNumber = input.poNumber.trim();
    let invoiceId: number;
    if ("paymentId" in bills) {
      const all = await readInvoices(tx, istDate(now), projectId);
      // someone else has drafted it since
      if (liveOf(all).includes(bills.paymentId)) return lastWrite(tx, projectId, now);
      const agreed = (await readAgreed(tx, projectId)).get(projectId);
      const bill = agreed && billables(agreed, liveOf(all)).find((b) => b.paymentId === bills.paymentId);
      if (!bill) return refused(`${projectId} has no payment ${bills.paymentId} to invoice`);
      invoiceId = await insertDraft(tx, { projectId, bill, poNumber, createdBy: by.id, now });
    } else {
      if (bills.lines.length === 0) return refused("an invoice needs a line");
      const bill = { title: titleFrom(bills.lines), paymentId: null, amountPaise: 0, description: "", note: "" };
      invoiceId = await insertDraft(tx, { projectId, bill, lines: bills.lines, poNumber, createdBy: by.id, now });
    }
    const [made] = await tx.select({ title: invoice.title, lines: invoice.lines }).from(invoice).where(eq(invoice.id, invoiceId));
    await log(tx, { projectId, by, text: `${by.name} drafted an invoice, ${made?.title}, ${formatRupees(linesTotal(made?.lines ?? []))}`, action: "draft invoice", after: { invoiceId }, at: now });
    return { kind: "done", invoiceId };
  });
});

export type DraftEdit = { lines: InvoiceLine[]; note: string; poNumber: string; dueDays: number };

/** Save a draft's fields. A draft for a payment in the proposal keeps the amount they signed; only its words change. */
export const editDraft = Effect.fn("editDraft")(function* (input: { invoiceId: number; rev: number; edit: DraftEdit; by: Editor; now?: Date }) {
  const { invoiceId, rev, edit, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const found = await lockInvoice(tx, invoiceId, now);
    if (!found) return refused(`no invoice ${invoiceId}`);
    const { inv } = found;
    if (inv.number) return refused(`${inv.number} is issued`);
    if (inv.rev !== rev) return lastWrite(tx, inv.project.id, now);
    const { lines, dueDays } = edit;
    const note = edit.note.trim();
    if (lines.length === 0 || note.length > MAX_INVOICE_NOTE) return refused("a line, and a shorter note");
    if (inv.paymentId && (lines.length !== 1 || linesTotal(lines) !== inv.totalPaise)) return refused(`${inv.title} is ${formatRupees(inv.totalPaise)} in the proposal`);
    const poNumber = edit.poNumber.trim();
    await tx
      .update(invoice)
      .set({ lines, note, poNumber: poNumber || null, dueDays, rev: rev + 1, ...(inv.paymentId ? {} : { title: titleFrom(lines) }) })
      .where(eq(invoice.id, invoiceId));
    const before = { lines: inv.facts.lines, note: inv.facts.note, poNumber: inv.facts.to.poNumber, dueDays: inv.dueDays };
    await tx.insert(audit).values({ crewId: by.id, projectId: inv.project.id, action: "edit invoice", before, after: { invoiceId, lines, note, poNumber, dueDays }, at: now });
    return { kind: "done" };
  });
});

export const deleteDraft = Effect.fn("deleteDraft")(function* (input: { invoiceId: number; by: Editor; now?: Date }) {
  const { invoiceId, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ projectId: string }>> => {
    const found = await lockInvoice(tx, invoiceId, now);
    if (!found) return refused(`no invoice ${invoiceId}`);
    const { inv } = found;
    if (inv.number) return refused(`${inv.number} is issued`);
    await tx.delete(invoice).where(eq(invoice.id, invoiceId));
    const before = { title: inv.title, lines: inv.facts.lines, note: inv.facts.note, poNumber: inv.facts.to.poNumber };
    await log(tx, { projectId: inv.project.id, by, text: `${by.name} deleted the draft invoice, ${inv.title}`, action: "delete invoice", before, after: { invoiceId }, at: now });
    return { kind: "done", projectId: inv.project.id };
  });
});

/** Give the next number of a series, one transaction at a time; null when it isn't the one `confirmed`. */
async function takeNumber(tx: Tx, kind: Kind, issuedIso: string, start: SeriesStart, confirmed: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('invoice-series'))`);
  const year = yearOf(issuedIso);
  const seq = nextSeq(kind, year, await lastSeq(tx, kind, year), start);
  const number = numberOf(kind, year, seq);
  return number === confirmed ? { number, year, seq } : null;
}

/** Someone the client can answer has to be sending it. */
async function canSend(tx: Tx, by: Editor) {
  const [me] = await tx.select({ email: crew.email }).from(crew).where(eq(crew.id, by.id));
  return Boolean(me?.email);
}

/** A client who gets an invoice can open it in /c, so the project is shared with them if it wasn't. */
async function shareFor(tx: Tx, p: Project, now: Date) {
  if (p.sharedAt) return;
  const [c] = await tx.select({ email: client.contactEmail }).from(client).where(eq(client.id, p.clientId));
  if (c?.email) await tx.update(project).set({ sharedAt: now, rev: p.rev + 1 }).where(eq(project.id, p.id));
}

/** What the crew had in front of them when they pressed Issue. */
export type Seen = { rev: number; businessRev: number; billingRev: number; number: string };

export const issueInvoice = Effect.fn("issueInvoice")(function* (input: { invoiceId: number; seen: Seen; by: Editor; now?: Date }) {
  const { invoiceId, seen, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ number: string }>> => {
    const found = await lockInvoice(tx, invoiceId, now);
    if (!found) return refused(`no invoice ${invoiceId}`);
    const { p, inv } = found;
    if (inv.number) return lastWrite(tx, p.id, now);
    const ours = await readBusiness(tx);
    const theirs = await readBilling(tx, p.clientId);
    if (inv.rev !== seen.rev || ours.rev !== seen.businessRev || theirs.rev !== seen.billingRev) return lastWrite(tx, p.id, now);
    const [missing] = missingFrom(inv.facts);
    if (missing) return refused(`not ready: ${missing.text}`);
    if (!(await canSend(tx, by))) return refused(`${by.id} has no address for the answer to go to`);

    const issuedIso = istDate(now);
    const taken = await takeNumber(tx, "invoice", issuedIso, ours.start, seen.number);
    if (!taken) return { kind: "stale", by: null, secondsAgo: null };
    const { lines, note } = inv.facts;
    const facts = factsFor({ title: inv.title, lines, note, poNumber: inv.facts.to.poNumber, dueDays: inv.dueDays, number: taken.number, issuedIso, business: ours.details, billing: theirs.details, contactEmail: inv.project.contactEmail });
    await tx
      .update(invoice)
      .set({ ...taken, issuedOn: issuedIso, dueOn: facts.dueIso, issuedAt: now, issuedBy: by.id, totalPaise: linesTotal(lines), facts, pdf: await drawInvoice(facts, now), rev: inv.rev + 1 })
      .where(eq(invoice.id, invoiceId));
    await shareFor(tx, p, now);
    await log(tx, { projectId: p.id, by, text: `${by.name} issued ${taken.number}, ${inv.title}, ${formatRupees(inv.totalPaise)}`, action: "issue invoice", after: { invoiceId, number: taken.number, totalPaise: inv.totalPaise }, at: now });
    await enqueue(tx, { kind: "invoice", key: invoiceKey(invoiceId), payload: { invoiceId }, runAfter: now });
    return { kind: "done", number: taken.number };
  });
});

/** Take some or all of what is still unpaid off an invoice, with a reason the client reads. Issued and emailed at once. */
export const creditInvoice = Effect.fn("creditInvoice")(function* (input: { invoiceId: number; amountPaise: number; reason: string; seen: { number: string; owedPaise: number }; by: Editor; now?: Date }) {
  const { invoiceId, amountPaise, seen, by } = input;
  const reason = input.reason.trim();
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ creditId: number; number: string }>> => {
    const found = await lockInvoice(tx, invoiceId, now);
    if (!found) return refused(`no invoice ${invoiceId}`);
    const { p, inv } = found;
    if (inv.kind !== "invoice" || !inv.number || !inv.issuedIso || !inv.dueIso) return refused(`${invoiceId} isn't an issued invoice`);
    if (owed(inv) !== seen.owedPaise) return lastWrite(tx, p.id, now);
    if (!Number.isInteger(amountPaise) || amountPaise <= 0 || amountPaise > owed(inv)) return refused(`a credit is up to ${formatRupees(owed(inv))}`);
    if (!reason || reason.length > MAX_REASON) return refused(`a reason of 1 to ${MAX_REASON} characters`);
    if (!(await canSend(tx, by))) return refused(`${by.id} has no address for the answer to go to`);

    const issuedIso = istDate(now);
    const taken = await takeNumber(tx, "credit", issuedIso, { year: null, seq: 1 }, seen.number);
    if (!taken) return { kind: "stale", by: null, secondsAgo: null };
    const lines = [{ description: `${inv.title}, ${amountPaise === inv.totalPaise ? "in full" : "in part"}`, amountPaise }];
    const facts: SheetFacts = {
      ...inv.facts,
      kind: "credit",
      number: taken.number,
      issuedIso,
      dueIso: null,
      lines,
      note: reason,
      against: { number: inv.number, issuedIso: inv.issuedIso, dueIso: inv.dueIso, title: inv.title, totalPaise: inv.totalPaise, creditedPaise: inv.creditedPaise + amountPaise, paidPaise: inv.receivedPaise + inv.tdsPaise, owedPaise: owed(inv) - amountPaise },
    };
    const [c] = await tx
      .insert(invoice)
      .values({
        projectId: p.id,
        kind: "credit",
        againstId: invoiceId,
        title: inv.title,
        lines,
        note: reason,
        dueDays: 0,
        createdBy: by.id,
        createdAt: now,
        ...taken,
        issuedOn: issuedIso,
        issuedAt: now,
        issuedBy: by.id,
        totalPaise: amountPaise,
        facts,
        pdf: await drawInvoice(facts, now),
      })
      .returning({ id: invoice.id });
    if (!c) throw new Error("the credit note insert returned nothing");
    await log(tx, { projectId: p.id, by, text: `${by.name} credited ${formatRupees(amountPaise)} on ${inv.number}`, action: "credit note", after: { creditId: c.id, number: taken.number, against: inv.number, amountPaise }, at: now });
    await enqueue(tx, { kind: "invoice", key: invoiceKey(c.id), payload: { invoiceId: c.id }, runAfter: now });
    return { kind: "done", creditId: c.id, number: taken.number };
  });
});

export type NewPayment = { receivedPaise: number; tdsPaise: number; receivedOn: string; method: PaymentMethod; reference: string };

const whole = (n: number) => Number.isInteger(n) && n >= 0;

/** Money that came in for an invoice, in full or in part. The receipt goes 10 seconds later, so Undo can stop it. */
export const recordPayment = Effect.fn("recordPayment")(function* (input: { invoiceId: number; paid: NewPayment; receipt: boolean; owedPaise: number; by: Editor; now?: Date }) {
  const { invoiceId, paid, receipt, owedPaise, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<{ paymentId: number }>> => {
    const found = await lockInvoice(tx, invoiceId, now);
    if (!found) return refused(`no invoice ${invoiceId}`);
    const { p, inv } = found;
    if (inv.kind !== "invoice" || !inv.number) return refused(`${invoiceId} isn't an issued invoice`);
    if (owed(inv) !== owedPaise) return lastWrite(tx, p.id, now);
    const { receivedPaise, tdsPaise, receivedOn, method } = paid;
    const settles = receivedPaise + tdsPaise;
    if (!whole(receivedPaise) || !whole(tdsPaise) || settles === 0 || settles > owed(inv)) return refused(`a payment is up to ${formatRupees(owed(inv))}`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(receivedOn) || Number.isNaN(Date.parse(receivedOn)) || receivedOn > istDate(now)) return refused(`${receivedOn} isn't a day it could have come in`);
    if (!paymentMethods.includes(method)) return refused(`no method ${String(method)}`);
    if (receipt && !(await canSend(tx, by))) return refused(`${by.id} has no address for the answer to go to`);
    const reference = paid.reference.trim().slice(0, 60);
    const [row] = await tx.insert(payment).values({ invoiceId, receivedPaise, tdsPaise, receivedOn, method, reference, recordedBy: by.id, at: now }).returning({ id: payment.id });
    if (!row) throw new Error("the payment insert returned nothing");
    // whoever said they had paid it has been heard
    await tx.update(paymentClaim).set({ checkedAt: now, checkedBy: by.id }).where(and(eq(paymentClaim.invoiceId, invoiceId), isNull(paymentClaim.checkedAt)));
    await log(tx, { projectId: p.id, by, text: paidText(by, inv.number, receivedPaise, tdsPaise), action: "payment", after: { paymentId: row.id, invoiceId, ...paid, reference }, at: now });
    if (receipt) await enqueue(tx, { kind: "receipt", key: receiptKey(row.id), payload: { paymentId: row.id }, runAfter: new Date(now.getTime() + UNDO_MS) });
    return { kind: "done", paymentId: row.id };
  });
});

const paidText = (by: Editor, number: string, received: number, tds: number) => `${by.name} recorded ${formatRupees(received)}${tds ? ` and ${formatRupees(tds)} TDS` : ""} for ${number}`;

/**
 * Take a payment off again. As Undo (`undo`) it is refused once the receipt has gone, and leaves no line in the
 * activity; pressed later, on the invoice's page, it works whatever was sent, for one that was typed wrong.
 */
export const removePayment = Effect.fn("removePayment")(function* (input: { paymentId: number; undo: boolean; by: Editor; now?: Date }) {
  const { paymentId, undo, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const [at] = await tx.select({ invoiceId: payment.invoiceId }).from(payment).where(eq(payment.id, paymentId));
    const found = at && (await lockInvoice(tx, at.invoiceId, now));
    // read again under the lock: someone may have taken it off while we waited
    const [row] = found ? await tx.select().from(payment).where(eq(payment.id, paymentId)) : [];
    if (!found || !row) return refused(`no payment ${paymentId}`);
    const { p, inv } = found;
    const [job] = await tx.select({ id: outbox.id }).from(outbox).where(eq(outbox.key, receiptKey(paymentId)));
    const stopped = await stopJob(tx, receiptKey(paymentId));
    if (undo && job && !stopped) return refused(`payment ${paymentId}'s receipt has gone`);
    // a receipt that never went has nothing to send now
    if (!stopped) await tx.delete(outbox).where(and(eq(outbox.key, receiptKey(paymentId)), isNull(outbox.doneAt)));
    await tx.update(paymentClaim).set({ checkedAt: null, checkedBy: null }).where(and(eq(paymentClaim.invoiceId, row.invoiceId), eq(paymentClaim.checkedAt, row.at)));
    await tx.delete(payment).where(eq(payment.id, paymentId));
    const { receivedPaise, tdsPaise, receivedOn, method, reference } = row;
    const change = { projectId: p.id, by, action: undo ? "undo payment" : "remove payment", before: { receivedPaise, tdsPaise, receivedOn, method, reference }, after: { paymentId, invoiceId: inv.id }, at: now };
    if (undo) {
      await tx.delete(activity).where(and(eq(activity.projectId, p.id), eq(activity.at, row.at), eq(activity.initials, by.initials)));
      await tx.insert(audit).values({ crewId: by.id, projectId: change.projectId, action: change.action, before: change.before, after: change.after, at: now });
    } else await log(tx, { ...change, text: `${by.name} removed the payment of ${formatRupees(receivedPaise + tdsPaise)} from ${inv.number}` });
    return { kind: "done" };
  });
});

/** Send a failed invoice, credit note or receipt email again, to the address as it is now. */
export const resendInvoice = Effect.fn("resendInvoice")(function* (input: { invoiceId: number; paymentId?: number; by: Editor; now?: Date }) {
  const { invoiceId, paymentId, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const found = await lockInvoice(tx, invoiceId, now);
    if (!found) return refused(`no invoice ${invoiceId}`);
    if (!(await reviveJob(tx, paymentId === undefined ? invoiceKey(invoiceId) : receiptKey(paymentId), now))) return refused(`invoice ${invoiceId}'s email hasn't failed`);
    await tx.insert(audit).values({ crewId: by.id, projectId: found.p.id, action: "resend invoice", before: {}, after: { invoiceId, ...(paymentId !== undefined && { paymentId }) }, at: now });
    return { kind: "done" };
  });
});

/** Save our own details. `nextSeq` is the next invoice number, taken only while this year has none. */
export const saveBusiness = Effect.fn("saveBusiness")(function* (input: { rev: number; details: BusinessDetails; nextSeq: number | null; by: Editor; now?: Date }) {
  const { rev, details, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    // one at a time, and not while a number is being given
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('invoice-series'))`);
    const was = await readBusiness(tx);
    if (was.rev !== rev) {
      const [last] = await tx.select({ name: crew.name, at: business.updatedAt }).from(business).leftJoin(crew, eq(crew.id, business.updatedBy));
      return { kind: "stale", by: last?.name ?? null, secondsAgo: last ? secondsSince(last.at, now) : null };
    }
    const year = yearOf(istDate(now));
    const start = input.nextSeq !== null && (await lastSeq(tx, "invoice", year)) === null ? { startYear: year, startSeq: input.nextSeq } : { startYear: was.start.year, startSeq: was.start.seq };
    const row = { ...details, ...start, rev: rev + 1, updatedBy: by.id, updatedAt: now };
    await tx.insert(business).values(row).onConflictDoUpdate({ target: business.id, set: row });
    await tx.insert(audit).values({ crewId: by.id, projectId: null, action: "business", before: { ...was.details, startYear: was.start.year, startSeq: was.start.seq }, after: { ...details, ...start }, at: now });
    return { kind: "done" };
  });
});

const orNull = (d: BillingDetails) => ({ name: d.name || null, address: d.address || null, email: d.email || null, gstin: d.gstin || null, vendorCode: d.vendorCode || null, tdsPct: d.tdsPct });

/** Save who pays, for project `projectId`'s client. Their other projects' drafts change with it; issued invoices don't. */
export const saveBilling = Effect.fn("saveBilling")(function* (input: { projectId: string; rev: number; details: BillingDetails; by: Editor; now?: Date }) {
  const { projectId, rev, details, by } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const [p] = await tx.select({ clientId: project.clientId }).from(project).where(eq(project.id, projectId));
    // the client's row is the lock: billing may not have one yet
    const [c] = p ? await tx.select({ id: client.id }).from(client).where(eq(client.id, p.clientId)).for("update") : [];
    if (!c) return refused(`no project ${projectId}`);
    const was = await readBilling(tx, c.id);
    if (was.rev !== rev) return lastWrite(tx, projectId, now);
    const row = { ...orNull(details), rev: rev + 1, updatedBy: by.id, updatedAt: now };
    await tx.insert(billing).values({ clientId: c.id, ...row }).onConflictDoUpdate({ target: billing.clientId, set: row });
    await log(tx, { projectId, by, text: `${by.name} changed who pays`, action: "billing", before: was.details, after: details, at: now });
    return { kind: "done" };
  });
});

/** The client changes where their invoices are emailed, from /c: anyone on a project shared with them (lib/projects/people.ts). */
export const setInvoiceEmail = Effect.fn("setInvoiceEmail")(function* (input: { projectId: string; email: string; to: string; now?: Date }) {
  const { projectId, email, to } = input;
  const now = input.now ?? new Date();
  return yield* transact(async (tx): Promise<Outcome<object>> => {
    const [p] = await tx.select({ clientId: project.clientId, sharedAt: project.sharedAt }).from(project).where(eq(project.id, projectId));
    const [c] = p?.sharedAt ? await tx.select().from(client).where(eq(client.id, p.clientId)).for("update") : [];
    const who = c ? await personOn(tx, projectId, email) : null;
    if (!c || !who) return refused(`${projectId} isn't this client's`);
    const was = await readBilling(tx, c.id);
    const row = { email: to, rev: was.rev + 1, updatedBy: null, updatedAt: now };
    await tx.insert(billing).values({ clientId: c.id, ...row }).onConflictDoUpdate({ target: billing.clientId, set: row });
    await tx.insert(activity).values({ projectId, initials: initials(who.name), text: `${firstName(who.name)} asked for invoices at ${to}`, at: now });
    return { kind: "done" };
  });
});
