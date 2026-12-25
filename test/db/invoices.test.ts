// Invoices on a real Postgres, one test for each rule in lib/invoices/write.ts: the draft a signature makes, numbers,
// what stops an issue, credit notes, payments and their receipts, and who sees what. Run: `pnpm test:db` (needs Docker).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { and, eq } from "drizzle-orm";
import { Effect } from "effect";
import { whoIs } from "@/lib/auth/auth";
import type { Database, Db } from "@/lib/db/db";
import { activity, audit, client, crew, invoice, payment, project } from "@/lib/db/schema";
import { noBilling, noBusiness, type BillingDetails, type BusinessDetails } from "@/lib/invoices/details";
import { loadBusiness, loadPdf, loadProjectInvoices } from "@/lib/invoices/load";
import { owed } from "@/lib/invoices/status";
import { createDraft, creditInvoice, deleteDraft, editDraft, issueInvoice, recordPayment, removePayment, resendInvoice, saveBilling, saveBusiness, setInvoiceEmail, type NewPayment } from "@/lib/invoices/write";
import type { Mailer } from "@/lib/jobs/mail";
import { drain } from "@/lib/jobs/outbox";
import { handlers } from "@/lib/jobs/tick";
import type { Editor } from "@/lib/projects/edit";
import type { Content } from "@/lib/proposals/content";
import { loadProposal } from "@/lib/proposals/load";
import { acceptProposal, saveDraft, sendProposal, startDraft } from "@/lib/proposals/write";
import { addRequest } from "@/lib/requests/add";
import { startHarness } from "./harness";

const aryan: Editor = { id: "aryan", name: "Aryan", initials: "AK" };
const mayank: Editor = { id: "mayank", name: "Mayank", initials: "MK" };
const T0 = new Date("2026-09-15T06:00:00Z");
const at = (s: number) => new Date(T0.getTime() + s * 1000);
const day = (d: number, s = 0) => at(d * 86_400 + s);

const ours: BusinessDetails = { ...noBusiness, legalName: "Name Surname", address: "12 Example Road, Pune 411000", accountName: "NAME SURNAME", bank: "Example Bank", account: "000000000000", ifsc: "EXMP0000000", upi: "name@examplebank" };
const theirs: BillingDetails = { ...noBilling, name: "Lumen Clinics Pvt. Ltd.", address: "14 Example Road, Bengaluru", email: "accounts@lumen.test", tdsPct: 2 };

/** ₹5,80,000 at 40/30/30, or ₹1,60,000 a month for 4 months */
const priced = (from: Content): Content => ({
  ...from,
  title: "Booking site",
  intro: "Half the calls to your front desk are people asking for a slot.",
  phases: [{ id: "build", name: "Build", startIso: "2026-10-06", endIso: "2026-12-16", note: "", lines: [{ id: "a", title: "Booking site", note: "", pricePaise: 5_80_000_00 }] }],
  monthly: { pricePaise: 1_60_000_00, days: 12, months: 4 },
  validUntilIso: "2026-10-01",
});

describe("invoices on Postgres", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let db: Database;
  let seq = 0;

  const failure = <A, E extends { _tag: string }>(e: Effect.Effect<A, E, Db | Mailer>) => h.run(e.pipe(Effect.as("ok"), Effect.catch((x: E) => Effect.succeed(x._tag))));
  const send = (now: Date) => h.run(drain(handlers, { now: () => now }));
  const of = async (projectId: string, now = day(2)) => {
    const x = await h.run(loadProjectInvoices(projectId, now));
    if (!x) throw new Error(`no project ${projectId}`);
    return x;
  };
  const one = async (projectId: string, id: number, now = day(2)) => {
    const inv = (await of(projectId, now)).invoices.find((i) => i.id === id);
    if (!inv) throw new Error(`no invoice ${id}`);
    return inv;
  };

  /** a client who signed, with everything an invoice needs filled in unless `billing` is null */
  const signed = async ({ plan = "fixed", billing = theirs }: { plan?: "fixed" | "monthly"; billing?: BillingDetails | null } = {}) => {
    const email = `priya${++seq}@lumen.test`;
    const { projectId } = await h.run(addRequest({ request: { name: "Dr. Priya Shetty", company: `Lumen Clinics ${seq}`, email, details: "Patients book by phone", source: "Call", referrer: "" }, by: aryan, now: at(0) }));
    await h.run(startDraft({ projectId, by: aryan, now: at(0) }));
    const draft = await h.run(loadProposal(projectId));
    if (!draft?.draft) throw new Error("no draft");
    const { draftRev } = await h.run(saveDraft({ projectId, draftRev: draft.draftRev, content: priced(draft.draft), by: aryan }));
    await h.run(sendProposal({ projectId, draftRev, note: "Here it is.", by: aryan, now: at(10) }));
    await send(at(30));
    await h.run(acceptProposal({ projectId, email, version: 1, plan, signerName: "Dr. Priya Shetty", company: "Lumen Clinics", poNumber: "LC/PO/7", signature: "M10 20 L30 40", now: day(1) }));
    if (billing) await h.run(saveBilling({ projectId, rev: (await of(projectId)).billing.rev, details: billing, by: aryan, now: day(1) }));
    const [first] = (await of(projectId)).invoices;
    if (!first) throw new Error("no first draft");
    return { projectId, email, id: first.id };
  };
  const issue = async (p: { projectId: string }, id: number, { now = day(2), by = aryan, number }: { now?: Date; by?: Editor; number?: string } = {}) => {
    const x = await of(p.projectId, now);
    const inv = await one(p.projectId, id, now);
    return issueInvoice({ invoiceId: id, seen: { rev: inv.rev, businessRev: x.business.rev, billingRev: x.billing.rev, number: number ?? x.next.invoice }, by, now });
  };
  /** signed, with the first invoice issued and emailed */
  const issued = async (options: Parameters<typeof signed>[0] = {}) => {
    const p = await signed(options);
    const { number } = await h.run(await issue(p, p.id));
    await send(day(2, 5));
    return { ...p, number };
  };
  const pay = (id: number, owedPaise: number, more: Partial<NewPayment> = {}, options: { receipt?: boolean; now?: Date; by?: Editor } = {}) =>
    recordPayment({ invoiceId: id, paid: { receivedPaise: owedPaise, tdsPaise: 0, receivedOn: "2026-09-18", method: "NEFT", reference: "HDFC0001", ...more }, receipt: options.receipt ?? true, owedPaise, by: options.by ?? aryan, now: options.now ?? day(3) });
  const credit = async (p: { projectId: string }, id: number, amountPaise: number, now = day(3)) => {
    const x = await of(p.projectId, now);
    return creditInvoice({ invoiceId: id, amountPaise, reason: "The careers page came out.", seen: { number: x.next.credit, owedPaise: owed(await one(p.projectId, id, now)) }, by: aryan, now });
  };

  before(async () => {
    h = await startHarness();
    db = await h.db();
    await db.update(crew).set({ email: "aryan@blank.test" }).where(eq(crew.id, "aryan"));
    await db.update(crew).set({ email: "mayank@blank.test" }).where(eq(crew.id, "mayank"));
  });
  after(async () => {
    await h?.stop();
  });

  test("signing drafts the first payment, made out to who they signed for, and it can't be issued until everything is there", async () => {
    const p = await signed({ billing: null });
    const x = await of(p.projectId);
    const [draft] = x.invoices;
    assert.deepEqual([x.invoices.length, draft?.state, draft?.totalPaise, draft?.paymentId, draft?.createdBy, draft?.facts.to.name, draft?.facts.to.poNumber], [1, "draft", 2_32_000_00, "start", null, "Lumen Clinics", "LC/PO/7"]);
    assert.deepEqual(x.toBill.billables.map((b) => b.paymentId), ["design", "golive"]);
    assert.equal(await failure(await issue(p, p.id)), "EditRefused", "nobody has typed our details");
    await h.run(saveBusiness({ rev: 0, details: ours, nextSeq: 4, by: aryan }));
    assert.equal(await failure(await issue(p, p.id)), "EditRefused", "no billing address");
    assert.equal(await failure(saveBusiness({ rev: 0, details: noBusiness, nextSeq: null, by: mayank })), "StaleEdit");
    await h.run(saveBilling({ projectId: p.projectId, rev: 0, details: theirs, by: aryan }));
    assert.equal(await failure(await issue(p, p.id)), "ok");
    assert.equal((await one(p.projectId, p.id)).number, "INV-26-27/004", "the number typed in Settings");
    assert.equal((await h.run(loadBusiness(day(2)))).startable, false);
  });

  test("the series has no gaps or repeats when two are issued at once, and starts again on 1 April", async () => {
    const [a, b] = [await signed(), await signed()];
    const now = new Date("2027-03-31T18:00:00Z"); // 23:30 in India
    const next = (await of(a.projectId, now)).next.invoice;
    const both = await Promise.all([failure(await issue(a, a.id, { now, number: next })), failure(await issue(b, b.id, { now, number: next }))]);
    assert.deepEqual(both.sort(), ["StaleEdit", "ok"], "the second is asked again");
    const late = (await one(a.projectId, a.id, now)).number ? b : a;
    const april = new Date("2027-03-31T18:31:00Z"); // 00:01 in India
    await h.run(await issue(late, late.id, { now: april }));
    assert.equal((await one(late.projectId, late.id, april)).number, "INV-27-28/001");
  });

  test("an issue is refused if the draft, our details or theirs changed after it was read", async () => {
    const p = await signed();
    const stale = await issue(p, p.id);
    await h.run(editDraft({ invoiceId: p.id, rev: 0, edit: { lines: (await one(p.projectId, p.id)).facts.lines, note: "New note", poNumber: "", dueDays: 15 }, by: mayank }));
    assert.equal(await failure(stale), "StaleEdit");
    const again = await issue(p, p.id);
    await h.run(saveBilling({ projectId: p.projectId, rev: (await of(p.projectId)).billing.rev, details: { ...theirs, address: "Elsewhere" }, by: mayank }));
    assert.equal(await failure(again), "StaleEdit");
    assert.equal(await failure(await issue(p, p.id)), "ok");
    assert.equal((await one(p.projectId, p.id)).dueIso, "2026-10-02");
  });

  test("an issued invoice is emailed with its file, copied to the contact, and never changes", async () => {
    const p = await signed();
    await db.update(project).set({ sharedAt: null }).where(eq(project.id, p.projectId));
    assert.equal(await whoIs(db, p.email), null);
    const { number } = await h.run(await issue(p, p.id));
    assert.equal((await whoIs(db, p.email))?.kind, "client", "they can open it in /c");
    await send(day(2, 5));
    const mail = h.sent.at(-1);
    assert.deepEqual([mail?.to, mail?.cc, mail?.reply_to, mail?.subject], [["accounts@lumen.test"], [p.email], "aryan@blank.test", `Invoice ${number} for ₹2,32,000`]);
    assert.match(mail?.text ?? "", /IFSC\s+EXMP0000000/);
    const pdf = await h.run(loadPdf(p.projectId, number));
    assert.equal(pdf?.subarray(0, 5).toString(), "%PDF-");
    assert.deepEqual([mail?.attachments?.[0]?.filename, mail?.attachments?.[0]?.content], [`${number.replace("/", "-")}.pdf`, pdf?.toString("base64")]);
    assert.equal(await h.run(loadPdf("someone-else", number)), null);

    const x = await of(p.projectId);
    await h.run(saveBilling({ projectId: p.projectId, rev: x.billing.rev, details: { ...theirs, name: "New Name Ltd." }, by: aryan }));
    assert.equal((await one(p.projectId, p.id)).facts.to.name, "Lumen Clinics Pvt. Ltd.");
    assert.equal(await failure(editDraft({ invoiceId: p.id, rev: 1, edit: { lines: x.invoices[0]!.facts.lines, note: "", poNumber: "", dueDays: 7 }, by: aryan })), "EditRefused");
    assert.equal(await failure(deleteDraft({ invoiceId: p.id, by: aryan })), "EditRefused");
    assert.equal(await failure(await issue(p, p.id)), "StaleEdit", "only once");
  });

  test("a failed email says so, and goes to the corrected address on the next try", async () => {
    const p = await signed();
    await h.run(await issue(p, p.id));
    h.answers.push(422);
    assert.equal((await send(day(2, 5))).dead, 1);
    assert.equal((await one(p.projectId, p.id)).email, "failed");
    assert.equal(await failure(setInvoiceEmail({ projectId: p.projectId, email: "someone@else.test", to: "x@y.test" })), "EditRefused", "only their contact can change it");
    await h.run(setInvoiceEmail({ projectId: p.projectId, email: p.email, to: "money@lumen.test", now: day(2, 20) }));
    await h.run(resendInvoice({ invoiceId: p.id, by: aryan, now: day(2, 30) }));
    await send(day(2, 31));
    assert.deepEqual([h.sent.at(-1)?.to, (await one(p.projectId, p.id)).email], [["money@lumen.test"], "sent"]);
    assert.equal(await failure(resendInvoice({ invoiceId: p.id, by: aryan })), "EditRefused");
  });

  test("a payment in the proposal is billed once, at the amount they signed; other work is typed", async () => {
    const p = await signed();
    const design = () => createDraft({ projectId: p.projectId, bills: { paymentId: "design" }, poNumber: "", by: aryan, now: day(2) });
    assert.equal(await failure(createDraft({ projectId: p.projectId, bills: { paymentId: "start" }, poNumber: "", by: aryan })), "StaleEdit");
    assert.deepEqual((await Promise.all([failure(design()), failure(design())])).sort(), ["StaleEdit", "ok"]);
    const made = (await of(p.projectId)).invoices[0]!;
    assert.deepEqual([made.title, made.totalPaise, made.createdBy?.name], ["Design sign-off", 1_74_000_00, "Aryan"]);
    const words = { note: "", poNumber: "PO-9", dueDays: 0 };
    assert.equal(await failure(editDraft({ invoiceId: made.id, rev: 0, edit: { ...words, lines: [{ description: "Less", amountPaise: 1 }] }, by: aryan })), "EditRefused");
    await h.run(editDraft({ invoiceId: made.id, rev: 0, edit: { ...words, lines: [{ description: "Design, signed off", amountPaise: made.totalPaise }] }, by: aryan }));
    assert.equal((await one(p.projectId, made.id)).facts.to.poNumber, "PO-9");
    await h.run(deleteDraft({ invoiceId: made.id, by: aryan }));
    assert.equal(await failure(design()), "ok", "deleting the draft frees the payment");

    const { invoiceId } = await h.run(createDraft({ projectId: p.projectId, bills: { lines: [{ description: "Photos", amountPaise: 5_000_00 }, { description: "Travel", amountPaise: 700_50 }] }, poNumber: "", by: aryan }));
    const typed = await one(p.projectId, invoiceId);
    assert.deepEqual([typed.title, typed.totalPaise, typed.paymentId], ["Photos", 5_700_50, null]);
  });

  test("a monthly plan bills month 1 when it is signed, then the next", async () => {
    const p = await signed({ plan: "monthly" });
    const x = await of(p.projectId);
    assert.deepEqual([x.invoices[0]?.title, x.invoices[0]?.totalPaise, x.toBill.billables.map((b) => b.title)], ["Month 1", 1_60_000_00, ["Month 2"]]);
  });

  test("a credit note takes off up to what is owed, and one in full frees the payment to be invoiced again", async () => {
    const p = await issued();
    assert.equal(await failure(await credit(p, p.id, 2_32_000_01)), "EditRefused");
    const { creditId, number } = await h.run(await credit(p, p.id, 32_000_00));
    await send(day(3, 5));
    const mail = h.sent.at(-1);
    assert.deepEqual([mail?.subject, mail?.attachments?.length], [`Credit note ${number} for ₹32,000`, 1]);
    assert.match(mail?.text ?? "", /The careers page came out\./);
    assert.match(mail?.text ?? "", /Left to pay\n₹2,00,000/);
    const inv = await one(p.projectId, p.id);
    assert.deepEqual([inv.creditedPaise, owed(inv), inv.state, inv.credits[0]?.id], [32_000_00, 2_00_000_00, "issued", creditId]);
    await h.run(await credit(p, p.id, 2_00_000_00));
    assert.equal((await one(p.projectId, p.id)).state, "credited");
    assert.deepEqual((await of(p.projectId)).toBill.billables.map((b) => b.paymentId), ["start", "design", "golive"]);
    assert.equal(await failure(pay(p.id, 0)), "EditRefused");
  });

  test("money comes in parts, never more than is owed, and two people can't record it twice", async () => {
    const p = await issued();
    const owes = 2_32_000_00;
    const tooMuch = { receivedPaise: owes, tdsPaise: 1 };
    assert.equal(await failure(pay(p.id, owes, tooMuch)), "EditRefused");
    assert.equal(await failure(pay(p.id, owes, { receivedOn: "2026-09-30" })), "EditRefused", "a day that hasn't come");
    const part = { receivedPaise: 1_00_000_00 };
    assert.deepEqual((await Promise.all([failure(pay(p.id, owes, part)), failure(pay(p.id, owes, part, { by: mayank }))])).sort(), ["StaleEdit", "ok"]);
    assert.deepEqual([(await one(p.projectId, p.id, day(3))).state, (await one(p.projectId, p.id, day(30))).state], ["part", "overdue"]);
    await h.run(pay(p.id, 1_32_000_00, { receivedPaise: 1_27_360_00, tdsPaise: 4_640_00 }));
    const inv = await one(p.projectId, p.id, day(30));
    assert.deepEqual([inv.state, inv.receivedPaise, inv.tdsPaise, owed(inv)], ["paid", 2_27_360_00, 4_640_00, 0]);
  });

  test("the receipt goes after 10 seconds, Undo stops it, and a wrong payment can still be removed later", async () => {
    const p = await issued();
    const settled = { receivedPaise: 2_27_360_00, tdsPaise: 4_640_00 };
    await send(day(3, 30)); // the receipts earlier tests left waiting
    const first = await h.run(pay(p.id, 2_32_000_00, settled, { now: day(3) }));
    await h.run(removePayment({ paymentId: first.paymentId, undo: true, by: aryan, now: day(3, 5) }));
    assert.equal((await send(day(3, 60))).done, 0);
    assert.equal((await one(p.projectId, p.id)).state, "issued");
    assert.equal((await db.select().from(activity).where(and(eq(activity.projectId, p.projectId), eq(activity.at, day(3))))).length, 0);

    const second = await h.run(pay(p.id, 2_32_000_00, settled, { now: day(4) }));
    await send(day(4, 11));
    const mail = h.sent.at(-1);
    assert.equal(mail?.subject, "Got your payment of ₹2,27,360");
    assert.match(mail?.text ?? "", /is paid in full/);
    assert.match(mail?.text ?? "", /Left to pay\s+₹3,48,000/, "of the whole project");
    assert.equal(await failure(removePayment({ paymentId: second.paymentId, undo: true, by: aryan, now: day(4, 12) })), "EditRefused");
    await h.run(removePayment({ paymentId: second.paymentId, undo: false, by: aryan, now: day(5) }));
    assert.equal((await db.select().from(payment).where(eq(payment.invoiceId, p.id))).length, 0);

    const quiet = await h.run(pay(p.id, 2_32_000_00, {}, { receipt: false, now: day(6) }));
    const sent = h.sent.length;
    await send(day(6, 60));
    assert.equal(h.sent.length, sent);
    assert.equal((await one(p.projectId, p.id)).payments.find((x) => x.id === quiet.paymentId)?.receipt, null);
  });

  test("a client with no address for the email, or a crew member with none for the answer, stops the issue", async () => {
    const p = await signed({ billing: { ...theirs, email: "" } });
    assert.equal((await one(p.projectId, p.id)).facts.to.email, p.email, "their contact's, when they gave no other");
    await db.update(crew).set({ email: null }).where(eq(crew.id, "mayank"));
    assert.equal(await failure(await issue(p, p.id, { by: mayank })), "EditRefused");
    await db.update(crew).set({ email: "mayank@blank.test" }).where(eq(crew.id, "mayank"));
    await db.update(client).set({ contactEmail: null }).where(eq(client.id, (await of(p.projectId)).toBill.clientId));
    assert.equal(await failure(await issue(p, p.id)), "EditRefused");
  });

  test("the audit has every write, with the old details, and the database refuses half an issue", async () => {
    const p = await issued();
    const { paymentId } = await h.run(pay(p.id, 2_32_000_00));
    await h.run(removePayment({ paymentId, undo: false, by: mayank, now: day(4) }));
    const actions = (await db.select().from(audit).where(eq(audit.projectId, p.projectId)).orderBy(audit.id)).map((a) => a.action);
    assert.deepEqual(actions.slice(2), ["billing", "issue invoice", "payment", "remove payment"]);
    const rev = (await h.run(loadBusiness())).rev;
    await h.run(saveBusiness({ rev, details: { ...ours, account: "111111111111" }, nextSeq: null, by: aryan }));
    const [last] = (await db.select().from(audit).where(eq(audit.action, "business")).orderBy(audit.id)).slice(-1);
    assert.deepEqual([last?.projectId, last?.before.account, last?.after.account], [null, "000000000000", "111111111111"]);
    await assert.rejects(db.update(invoice).set({ pdf: null }).where(eq(invoice.id, p.id)));
  });
});
