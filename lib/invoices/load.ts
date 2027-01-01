// Invoices out of Postgres, in the shape the pages read (./record.ts). The PDF's bytes are only read by `loadPdf`: every
// other query leaves the column out, so a list never carries the files.
import { and, asc, desc, eq, getTableColumns, inArray, isNotNull, isNull, max, sql } from "drizzle-orm";
import { Effect } from "effect";
import { kept } from "@/lib/projects/kept";
import { readAccepted } from "@/lib/changes/load";
import { Db, type Database } from "@/lib/db/db";
import { acceptance, billing, business, client, crew, invoice, outbox, payment, paymentClaim, project, proposal, proposalVersion } from "@/lib/db/schema";
import { istDate } from "@/lib/platform/format";
import { billables, type Agreed, type Billable } from "./billable";
import { noBilling, noBusiness, type BillingDetails, type BusinessDetails } from "./details";
import { nextSeq, numberOf, yearOf, type Kind, type SeriesStart } from "./number";
import { factsFor, type EmailState, type InvoiceRecord, type Person } from "./record";
import { linesTotal } from "./sheet";
import { stateOf, tdsRate } from "./status";

type Reader = Pick<Database, "select">;

/** The outbox keys of an invoice's or a credit note's email, and of a payment's receipt. */
export const invoiceKey = (invoiceId: number) => `invoice:${invoiceId}`;
export const receiptKey = (paymentId: number) => `receipt:${paymentId}`;

export type Business = { details: BusinessDetails; rev: number; start: SeriesStart };

/** Our own details, empty before anyone has typed them. */
export async function readBusiness(db: Reader): Promise<Business> {
  const [b] = await db.select().from(business);
  if (!b) return { details: noBusiness, rev: 0, start: { year: null, seq: 1 } };
  const { legalName, tradingAs, address, phone, email, accountName, bank, account, ifsc, upi, dueDays } = b;
  return { details: { legalName, tradingAs, address, phone, email, accountName, bank, account, ifsc, upi, dueDays }, rev: b.rev, start: { year: b.startYear, seq: b.startSeq } };
}

const billingOf = (b: typeof billing.$inferSelect | null | undefined): BillingDetails =>
  b ? { name: b.name ?? "", address: b.address ?? "", email: b.email ?? "", gstin: b.gstin ?? "", vendorCode: b.vendorCode ?? "", tdsPct: tdsRate(b.tdsPct) } : noBilling;

export type Billing = { details: BillingDetails; rev: number };

export async function readBilling(db: Reader, clientId: string): Promise<Billing> {
  const [b] = await db.select().from(billing).where(eq(billing.clientId, clientId));
  return { details: billingOf(b), rev: b?.rev ?? 0 };
}

/** The highest number given so far in a series, or null. */
export async function lastSeq(db: Reader, kind: Kind, year: number): Promise<number | null> {
  const [row] = await db.select({ seq: max(invoice.seq) }).from(invoice).where(and(eq(invoice.kind, kind), eq(invoice.year, year)));
  return row?.seq ?? null;
}

/** The number each kind gets next if it is issued on `iso`. */
export async function readNext(db: Reader, iso: string, start: SeriesStart): Promise<Record<Kind, string>> {
  const year = yearOf(iso);
  const [inv, cn] = await Promise.all([lastSeq(db, "invoice", year), lastSeq(db, "credit", year)]);
  return { invoice: numberOf("invoice", year, nextSeq("invoice", year, inv, start)), credit: numberOf("credit", year, nextSeq("credit", year, cn, start)) };
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- named to leave it out
const { pdf: _pdf, ...columns } = getTableColumns(invoice);

/** Every invoice and credit note, or one project's, newest first. */
export async function readInvoices(db: Reader, todayIso: string, projectId?: string): Promise<InvoiceRecord[]> {
  const mine = projectId === undefined ? undefined : eq(invoice.projectId, projectId);
  // one after the other, because ./write.ts reads them inside a transaction, which is a single connection
  const rows = await db
    .select({ i: columns, clientId: client.id, clientName: client.name, contactName: client.contactName, contactEmail: client.contactEmail, b: billing })
    .from(invoice)
    .innerJoin(project, eq(project.id, invoice.projectId))
    .innerJoin(client, eq(client.id, project.clientId))
    .leftJoin(billing, eq(billing.clientId, client.id))
    .where(mine)
    .orderBy(desc(invoice.id));
  if (rows.length === 0) return [];
  const payments = await db.select({ p: payment }).from(payment).innerJoin(invoice, eq(invoice.id, payment.invoiceId)).where(mine).orderBy(asc(payment.receivedOn), asc(payment.id));
  const claims = await db.select({ c: paymentClaim }).from(paymentClaim).innerJoin(invoice, eq(invoice.id, paymentClaim.invoiceId)).where(and(mine, isNull(paymentClaim.checkedAt))).orderBy(desc(paymentClaim.id));
  const people = await db.select({ id: crew.id, name: crew.name, initials: crew.initials }).from(crew);
  const ours = await readBusiness(db);
  const keys = [...rows.filter((r) => r.i.number).map((r) => invoiceKey(r.i.id)), ...payments.map((x) => receiptKey(x.p.id))];
  const jobs = keys.length ? await db.select({ key: outbox.key, doneAt: outbox.doneAt, deadAt: outbox.deadAt }).from(outbox).where(inArray(outbox.key, keys)) : [];
  const chased = await db
    .select({ invoiceId: sql<string>`${outbox.payload}->>'invoiceId'`, onIso: sql<string>`${outbox.payload}->>'onIso'`, doneAt: outbox.doneAt, deadAt: outbox.deadAt })
    .from(outbox)
    .where(and(inArray(outbox.kind, ["invoice-due", "invoice-reminder"]), inArray(sql`${outbox.payload}->>'invoiceId'`, rows.map((r) => String(r.i.id)))))
    .orderBy(asc(outbox.id));
  const emailOf = (key: string): EmailState | null => {
    const job = jobs.find((j) => j.key === key);
    return job ? (job.deadAt ? "failed" : job.doneAt ? "sent" : "sending") : null;
  };
  const person = (id: string | null): Person | null => {
    const c = people.find((c) => c.id === id);
    return c ? { name: c.name, initials: c.initials } : null;
  };

  return rows.map(({ i, clientId, clientName, contactName, contactEmail, b }): InvoiceRecord => {
    const credits = rows.flatMap(({ i: c }) => (c.againstId === i.id && c.number && c.issuedOn ? [{ id: c.id, number: c.number, totalPaise: c.totalPaise ?? 0, issuedIso: c.issuedOn }] : []));
    const paid = payments.filter((x) => x.p.invoiceId === i.id).map((x) => x.p);
    const against = rows.find((x) => x.i.id === i.againstId)?.i;
    const details = billingOf(b);
    const settled = {
      totalPaise: i.totalPaise ?? linesTotal(i.lines),
      creditedPaise: credits.reduce((sum, c) => sum + c.totalPaise, 0),
      receivedPaise: paid.reduce((sum, p) => sum + p.receivedPaise, 0),
      tdsPaise: paid.reduce((sum, p) => sum + p.tdsPaise, 0),
    };
    return {
      id: i.id,
      kind: i.kind,
      project: { id: i.projectId, clientId, clientName, contactName, contactEmail: contactEmail ?? "" },
      number: i.number,
      title: i.title,
      paymentId: i.paymentId,
      dueDays: i.dueDays,
      rev: i.rev,
      facts: i.facts ?? factsFor({ title: i.title, lines: i.lines, note: i.note, poNumber: i.poNumber ?? "", dueDays: i.dueDays, number: null, issuedIso: todayIso, business: ours.details, billing: details, contactEmail: contactEmail ?? "" }),
      createdIso: istDate(i.createdAt),
      createdBy: person(i.createdBy),
      issuedIso: i.issuedOn,
      issuedBy: person(i.issuedBy),
      dueIso: i.dueOn,
      ...settled,
      // a credit note is done as soon as it is issued
      state: i.kind === "credit" ? "credited" : stateOf({ ...settled, dueIso: i.dueOn }, todayIso),
      tdsPct: details.tdsPct,
      against: against?.number ? { id: against.id, number: against.number } : null,
      credits,
      payments: paid.map((p) => ({ id: p.id, receivedPaise: p.receivedPaise, tdsPaise: p.tdsPaise, onIso: p.receivedOn, method: p.method, reference: p.reference, by: person(p.recordedBy), atIso: p.at.toISOString(), receipt: emailOf(receiptKey(p.id)) })),
      email: i.number ? emailOf(invoiceKey(i.id)) : null,
      claim: claims.flatMap(({ c }) => (c.invoiceId === i.id ? [{ id: c.id, reference: c.reference, by: c.clientName, onIso: istDate(c.at) }] : []))[0],
      reminders: chased.flatMap((c) => (c.invoiceId === String(i.id) ? [{ onIso: c.onIso, email: c.deadAt ? ("failed" as const) : c.doneAt ? ("sent" as const) : ("sending" as const) }] : [])),
    };
  });
}

/** The proposal's payments that have an invoice which isn't credited in full; drafts count. */
export const liveOf = (invoices: readonly InvoiceRecord[]) => invoices.flatMap((i) => (i.kind === "invoice" && i.state !== "credited" && i.paymentId ? [i.paymentId] : []));

/** What a client signed and the changes they accepted since, for working out what can be invoiced; projects without a signature aren't in the map. */
export async function readAgreed(db: Reader, projectId?: string): Promise<Map<string, Agreed & { poNumber: string }>> {
  const rows = await db
    .select({ projectId: acceptance.projectId, plan: acceptance.plan, poNumber: acceptance.poNumber, content: proposalVersion.content, number: proposal.number })
    .from(acceptance)
    .innerJoin(proposalVersion, eq(proposalVersion.id, acceptance.versionId))
    .innerJoin(proposal, eq(proposal.projectId, acceptance.projectId))
    .where(projectId === undefined ? undefined : eq(acceptance.projectId, projectId));
  const changes = await readAccepted(db, projectId);
  return new Map(rows.map(({ projectId: id, poNumber, ...agreed }) => [id, { ...agreed, poNumber: poNumber ?? "", changes: changes.filter((c) => c.projectId === id) }]));
}

/** `proposal` is the number of the one they signed, null when they haven't signed any. */
export type ProjectToBill = { id: string; name: string; summary: string; clientId: string; clientName: string; contactEmail: string; proposal: string | null; billables: Billable[]; poNumber: string };

/** What New invoice offers: one project, or every one the crew hasn't marked as spam. */
export async function readToBill(db: Reader, invoices: readonly InvoiceRecord[], projectId?: string): Promise<ProjectToBill[]> {
  const [projects, agreed] = await Promise.all([
    db
      .select({ id: project.id, name: project.name, summary: project.summary, clientId: client.id, clientName: client.name, contactEmail: client.contactEmail })
      .from(project)
      .innerJoin(client, eq(client.id, project.clientId))
      .where(projectId === undefined ? kept(db) : eq(project.id, projectId))
      .orderBy(asc(client.name), desc(project.createdAt)),
    readAgreed(db, projectId),
  ]);
  return projects.map((p) => {
    const mine = invoices.filter((i) => i.project.id === p.id);
    const a = agreed.get(p.id);
    return { ...p, contactEmail: p.contactEmail ?? "", proposal: a?.number ?? null, billables: a ? billables(a, liveOf(mine)) : [], poNumber: mine.find((i) => i.facts.to.poNumber)?.facts.to.poNumber ?? a?.poNumber ?? "" };
  });
}

/** Every invoice and credit note: the list, the sidebar's count and Cmd K. */
export const loadInvoices = Effect.fn("loadInvoices")(function* (now: Date = new Date()) {
  const { use } = yield* Db;
  return yield* use((db) => readInvoices(db, istDate(now)));
});

/** What New invoice can bill, given the invoices there are. */
export const loadToBill = Effect.fn("loadToBill")(function* (invoices: readonly InvoiceRecord[]) {
  const { use } = yield* Db;
  return yield* use((db) => readToBill(db, invoices));
});

/** One project's invoices with everything its pages need around them, or null when there is no such project. */
export const loadProjectInvoices = Effect.fn("loadProjectInvoices")(function* (projectId: string, now: Date = new Date()) {
  const { use } = yield* Db;
  const todayIso = istDate(now);
  return yield* use(async (db) => {
    const invoices = await readInvoices(db, todayIso, projectId);
    const [toBill] = await readToBill(db, invoices, projectId);
    if (!toBill) return null;
    const [agreed, ours, theirs] = await Promise.all([readAgreed(db, projectId), readBusiness(db), readBilling(db, toBill.clientId)]);
    return { invoices, toBill, agreed: agreed.get(projectId) ?? null, business: ours, billing: theirs, next: await readNext(db, todayIso, ours.start), todayIso };
  });
});
export type ProjectInvoices = NonNullable<Effect.Success<ReturnType<typeof loadProjectInvoices>>>;

/** The project an invoice is on, by the invoice's id. */
export const projectOfInvoice = Effect.fn("projectOfInvoice")(function* (invoiceId: number) {
  const { use } = yield* Db;
  const [row] = yield* use((db) => db.select({ projectId: invoice.projectId }).from(invoice).where(eq(invoice.id, invoiceId)));
  return row?.projectId ?? null;
});

/** Settings: our details, the next numbers, and whether the next invoice number can still be chosen. */
export const loadBusiness = Effect.fn("loadBusiness")(function* (now: Date = new Date()) {
  const { use } = yield* Db;
  const todayIso = istDate(now);
  return yield* use(async (db) => {
    const ours = await readBusiness(db);
    const [next, last] = await Promise.all([readNext(db, todayIso, ours.start), lastSeq(db, "invoice", yearOf(todayIso))]);
    return { ...ours, next, year: yearOf(todayIso), startable: last === null };
  });
});

/** An issued document's file, as it was sent. `projectId` keeps a client to their own. */
export const loadPdf = Effect.fn("loadPdf")(function* (projectId: string, number: string) {
  const { use } = yield* Db;
  const [row] = yield* use((db) => db.select({ pdf: invoice.pdf }).from(invoice).where(and(eq(invoice.projectId, projectId), eq(invoice.number, number), isNotNull(invoice.pdf))));
  return row?.pdf ?? null;
});
