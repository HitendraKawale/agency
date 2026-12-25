// Referrals on a real Postgres, from someone opening a referrer's link to the money they get for it: who a request is put down
// to, what each paid invoice earns, what we've paid them and the two emails. Run: `pnpm test:db` (needs Docker).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { and, desc, eq } from "drizzle-orm";
import { Effect } from "effect";
import type { Database, Db } from "@/lib/db/db";
import { activity, audit, client, crew, payout, project, referrer, request } from "@/lib/db/schema";
import { noBilling, noBusiness } from "@/lib/invoices/details";
import { loadProjectInvoices } from "@/lib/invoices/load";
import { owed } from "@/lib/invoices/status";
import { createDraft, creditInvoice, issueInvoice, recordPayment, saveBilling, saveBusiness } from "@/lib/invoices/write";
import type { Mailer } from "@/lib/jobs/mail";
import { drain } from "@/lib/jobs/outbox";
import { handlers } from "@/lib/jobs/tick";
import type { Editor } from "@/lib/projects/edit";
import { noReferrer } from "@/lib/referrals/details";
import { countOwed, findReferrer, loadInvoiceReferral, loadReferrals, loadSource } from "@/lib/referrals/load";
import { earned, groupOf, owedTo } from "@/lib/referrals/share";
import { addCost, addReferrer, editReferrer, endReferrer, ensureReferrerFor, recordPayout, removeCost, removePayout, resendReferral, tagProject, tellReferrer, untellReferrer, type NewPayout } from "@/lib/referrals/write";
import { addRequest } from "@/lib/requests/add";
import { saveRequest } from "@/lib/requests/save";
import { startHarness } from "./harness";

const aryan: Editor = { id: "aryan", name: "Aryan", initials: "AK" };
const mayank: Editor = { id: "mayank", name: "Mayank", initials: "MK" };
const T0 = new Date("2026-09-15T06:00:00Z");
const day = (d: number, s = 0) => new Date(T0.getTime() + (d * 86_400 + s) * 1000);
const iso = (d: number) => day(d).toISOString().slice(0, 10);

describe("referrals on Postgres", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let db: Database;
  let seq = 0;

  const failure = <A, E extends { _tag: string }>(e: Effect.Effect<A, E, Db | Mailer>) => h.run(e.pipe(Effect.as("ok"), Effect.catch((x: E) => Effect.succeed(x._tag))));
  const send = (now: Date) => h.run(drain(handlers, { now: () => now }));
  const one = async (id: string, now = day(20)) => {
    const r = (await h.run(loadReferrals(now))).referrers.find((r) => r.id === id);
    if (!r) throw new Error(`no referrer ${id}`);
    return r;
  };
  const projectRow = async (id: string) => (await db.select().from(project).where(eq(project.id, id)))[0];
  /** a request from the site, sent from a browser that opened /r/<via> */
  const fromSite = (via: string | null, more: Partial<{ email: string; company: string; now: Date }> = {}) => {
    const n = ++seq;
    const { email = `priya${n}@lumen.test`, company = `Lumen ${n}`, now = day(0) } = more;
    return h.run(saveRequest(`visit-ref-${String(n).padStart(4, "0")}`, { name: "Priya Shetty", email, company, details: "Patients book by phone" }, { origin: "", country: "IN", lines: {} }, { referrerId: via, at: now })).then((r) => r.projectId);
  };
  const add = (name: string, more: Partial<typeof noReferrer> = {}, now = day(0)) => h.run(addReferrer({ details: { ...noReferrer, name, email: `${name.toLowerCase().replace(/\W/g, "")}@friend.test`, ...more }, by: aryan, now })).then((r) => r.id);
  const books = async (projectId: string, now: Date) => {
    const x = await h.run(loadProjectInvoices(projectId, now));
    if (!x) throw new Error(`no project ${projectId}`);
    return x;
  };
  const invoiceOf = async (projectId: string, id: number, now = day(20)) => {
    const i = (await books(projectId, now)).invoices.find((i) => i.id === id);
    if (!i) throw new Error(`no invoice ${id}`);
    return i;
  };
  /** an issued invoice for `paise` on a project */
  const bill = async (projectId: string, paise: number, now = day(2)) => {
    if ((await books(projectId, now)).billing.rev === 0) await h.run(saveBilling({ projectId, rev: 0, details: { ...noBilling, name: "Lumen Pvt. Ltd.", address: "14 Example Road", email: "accounts@lumen.test", tdsPct: 0 }, by: aryan, now }));
    const { invoiceId } = await h.run(createDraft({ projectId, bills: { lines: [{ description: "Booking site", amountPaise: paise }] }, poNumber: "", by: aryan, now }));
    const x = await books(projectId, now);
    await h.run(issueInvoice({ invoiceId, seen: { rev: 0, businessRev: x.business.rev, billingRev: x.billing.rev, number: x.next.invoice }, by: aryan, now }));
    return invoiceId;
  };
  const pay = async (projectId: string, invoiceId: number, received: number, { tds = 0, d = 5 } = {}) =>
    h.run(recordPayment({ invoiceId, owedPaise: owed(await invoiceOf(projectId, invoiceId)), paid: { receivedPaise: received, tdsPaise: tds, receivedOn: iso(d), method: "NEFT", reference: "" }, receipt: false, by: aryan, now: day(d) }));
  const credit = async (projectId: string, invoiceId: number, amountPaise: number, now = day(4)) => {
    const x = await books(projectId, now);
    return h.run(creditInvoice({ invoiceId, amountPaise, reason: "A page came out.", seen: { number: x.next.credit, owedPaise: owed(await invoiceOf(projectId, invoiceId, now)) }, by: aryan, now }));
  };
  const payoutOf = (referrerId: string, owedPaise: number, more: Partial<NewPayout> = {}, { email = false, now = day(10), by = aryan } = {}) =>
    recordPayout({ referrerId, owedPaise, email, by, now, paid: { paise: owedPaise, method: "upi", reference: "UTR1", onIso: iso(10), ...more } });

  before(async () => {
    h = await startHarness();
    db = await h.db();
    await db.update(crew).set({ email: "aryan@blank.test" }).where(eq(crew.id, "aryan"));
    await h.run(saveBusiness({ rev: 0, details: { ...noBusiness, legalName: "Name Surname", address: "12 Example Road", accountName: "NAME", bank: "Example Bank", account: "000000000000", ifsc: "EXMP0000000", upi: "name@examplebank" }, nextSeq: null, by: aryan }));
  });
  after(async () => {
    await h?.stop();
  });

  test("the whole way: a link, a request, an invoice with a cost and a credit note, the share, the email, the payout", async () => {
    const id = await add("Kunal Parikh");
    assert.equal(id, "kunal-parikh");
    assert.deepEqual(await h.run(findReferrer(id)), { id });
    const p = await fromSite(id);
    const row = await projectRow(p);
    assert.deepEqual([row?.referrerId, row?.referrer, row?.sourceLabel], [id, "Kunal Parikh", "Referral"]);
    const [line] = await db.select({ text: activity.text }).from(activity).where(eq(activity.projectId, p));
    assert.equal(line?.text, "Priya sent a request through Kunal Parikh's link");
    assert.equal(groupOf(await one(id)), "none");

    const i = await bill(p, 1_50_000_00);
    await h.run(addCost({ invoiceId: i, label: "Hosting", paise: 16_880_00, by: aryan, now: day(3) }));
    await credit(p, i, 13_120_00);
    await pay(p, i, 1_00_000_00);
    assert.equal(earned(await one(id)), 0, "part paid earns nothing");
    await pay(p, i, 34_142_40, { tds: 2_737_60, d: 6 });
    // 1,50,000 less 13,120 credited came in, TDS and all; less 16,880 of costs is 1,20,000
    let r = await one(id);
    assert.deepEqual([owedTo(r), groupOf(r), r.workings[0]?.paidIso, r.workings[0]?.cameInPaise], [24_000_00, "owed", iso(6), 1_36_880_00]);
    assert.equal(await h.run(countOwed(day(7))), 1);
    const seen = await h.run(loadInvoiceReferral(await invoiceOf(p, i)));
    assert.deepEqual([seen.referrer?.id, seen.working.sharePaise, seen.costs.map((c) => c.label)], [id, 24_000_00, ["Hosting"]]);

    await h.run(tellReferrer({ referrerId: id, owedPaise: 24_000_00, by: aryan, now: day(7) }));
    const before = h.sent.length;
    await send(day(7, 5));
    assert.equal(h.sent.slice(before).filter((m) => m.to[0] === "kunalparikh@friend.test").length, 0, "ten seconds to undo it");
    await send(day(7, 11));
    const told = h.sent.at(-1);
    assert.deepEqual([told?.to, told?.reply_to, told?.subject], [["kunalparikh@friend.test"], "aryan@blank.test", "You earned ₹24,000 from Lumen 1"]);
    assert.match(told?.text ?? "", /₹1,36,880[\s\S]*−₹16,880[\s\S]*₹1,20,000[\s\S]*₹24,000/);
    assert.doesNotMatch(told?.text ?? "", /your own next invoice/, "he isn't a client");

    await h.run(payoutOf(id, 24_000_00, {}, { email: true }));
    await send(day(10, 11));
    assert.deepEqual([h.sent.at(-1)?.to, h.sent.at(-1)?.subject], [["kunalparikh@friend.test"], "We paid you ₹24,000"]);
    r = await one(id);
    assert.deepEqual([owedTo(r), groupOf(r), r.payouts[0]?.email, r.told?.email], [0, "paid", "sent", "sent"]);
    assert.deepEqual(r.activity.map((a) => a.text), [
      "Aryan paid ₹24,000 by UPI",
      "Aryan emailed Kunal what they've earned",
      "Lumen 1 paid INV-26-27/001, ₹24,000 earned",
      "Lumen 1 came in through the link",
      "Aryan added Kunal",
    ]);
  });

  test("the link counts for new people only: not a client we have, the referrer, an unknown id or one who ended", async () => {
    const id = await add("Neha Joshi");
    await fromSite(null, { email: "known@tidal.test", company: "Tidal" });
    const tags = async (via: string, email?: string) => (await projectRow(await fromSite(via, { email })))?.referrerId ?? null;
    assert.equal(await tags(id, "Known@Tidal.test"), null);
    assert.equal(await tags(id, "NehaJoshi@friend.test"), null);
    assert.equal(await tags("nobody"), null);
    assert.equal(await tags("'; drop table referrer; --"), null);
    assert.equal(await tags(id), id);
    await h.run(endReferrer({ id, ended: true, by: aryan }));
    assert.equal(await h.run(findReferrer(id)), null);
    assert.equal(await tags(id), null);
    await h.run(endReferrer({ id, ended: false, by: aryan }));
    assert.equal(await tags(id), id);
  });

  test("a client's later work keeps earning for whoever sent them, even once that referrer has ended", async () => {
    const id = await add("Himansu Rawal");
    const first = await fromSite(id, { email: "a@rain.test", company: "Rainpulse" });
    const { projectId: second } = await h.run(addRequest({ request: { name: "A", company: "", email: "a@rain.test", details: "An app next", source: "Call", referrer: "" }, by: aryan, now: day(1) }));
    assert.equal((await projectRow(second))?.referrerId, null);
    await h.run(endReferrer({ id, ended: true, by: aryan, now: day(2) }));
    const i = await bill(second, 10_000_01);
    await pay(second, i, 10_000_01);
    const r = await one(id);
    assert.equal(owedTo(r), 2_000_00, "rounded down");
    assert.deepEqual(r.projects.map((p) => [p.id, p.tagged]), [[first, true], [second, false]]);
  });

  test("a project is tagged by hand, once at a time, and taking it off brings back the name typed when it was filed", async () => {
    const [a, b] = [await add("Shreyam Shah"), await add("Vivek Mengji")];
    const { projectId } = await h.run(addRequest({ request: { name: "Sana", company: "Northfold", email: "sana@north.test", details: "A site", source: "Referral", referrer: "Shreyam, from college" }, by: aryan, now: day(0) }));
    const rev = (await projectRow(projectId))?.rev ?? 0;
    const put = (from: string | null, to: string | null) => tagProject({ projectId, from, to, by: mayank, now: day(1) });
    assert.deepEqual((await Promise.all([failure(put(null, a)), failure(put(null, b))])).sort(), ["StaleEdit", "ok"]);
    const now = await projectRow(projectId);
    assert.equal(now?.rev, rev + 1);
    await h.run(put(now?.referrerId ?? null, a === now?.referrerId ? b : a));
    const last = await projectRow(projectId);
    await h.run(put(last?.referrerId ?? null, null));
    const off = await projectRow(projectId);
    assert.deepEqual([off?.referrerId, off?.referrer], [null, "Shreyam, from college"]);
    assert.equal(await failure(put(null, "nobody")), "EditRefused");
    const [me] = await db.select({ id: referrer.id }).from(referrer).where(eq(referrer.id, a));
    await h.run(editReferrer({ id: me?.id ?? "", from: { ...noReferrer, name: "Shreyam Shah", email: "shreyamshah@friend.test" }, to: { ...noReferrer, name: "Shreyam Shah", email: "shreyamshah@friend.test", clientId: off?.clientId ?? null, takes: "credit" }, by: aryan }));
    assert.equal(await failure(put(null, a)), "EditRefused", "nobody refers themselves");
    assert.equal(await failure(editReferrer({ id: b, from: { ...noReferrer, name: "Someone else" }, to: noReferrer, by: aryan })), "StaleEdit");
  });

  test("a payout can't be more than is owed or go twice, and Undo stops its email", async () => {
    const id = await add("Meher Bose");
    const p = await fromSite(id);
    const i = await bill(p, 50_000_00);
    assert.equal(await failure(payoutOf(id, 0, { paise: 1_00 })), "EditRefused", "nothing is owed yet");
    await pay(p, i, 50_000_00);
    assert.equal(await failure(payoutOf(id, 10_000_00, { paise: 10_000_01 })), "EditRefused");
    assert.equal(await failure(payoutOf(id, 10_000_00, { onIso: iso(11) })), "EditRefused", "not a day ahead");
    assert.deepEqual((await Promise.all([failure(payoutOf(id, 10_000_00)), failure(payoutOf(id, 10_000_00, {}, { by: mayank }))])).sort(), ["StaleEdit", "ok"]);
    const [only] = await db.select().from(payout).where(eq(payout.referrerId, id));
    await h.run(removePayout({ payoutId: only?.id ?? 0, undo: true, by: aryan, now: day(10, 3) }));
    assert.equal(owedTo(await one(id)), 10_000_00);

    // the invoices' own emails out of the way first
    await send(day(10));
    const { payoutId } = await h.run(payoutOf(id, 10_000_00, { paise: 4_000_00 }, { email: true }));
    await h.run(removePayout({ payoutId, undo: true, by: aryan, now: day(10, 5) }));
    const count = h.sent.length;
    await send(day(10, 30));
    assert.equal(h.sent.length, count);
    const { payoutId: again } = await h.run(payoutOf(id, 10_000_00, { paise: 4_000_00 }, { email: true, now: day(11) }));
    h.answers.push(422);
    await send(day(11, 11));
    assert.equal((await one(id)).payouts[0]?.email, "failed");
    await h.run(resendReferral({ what: { payoutId: again }, by: aryan, now: day(11, 20) }));
    await send(day(11, 21));
    assert.equal(await failure(removePayout({ payoutId: again, undo: true, by: aryan, now: day(11, 25) })), "EditRefused", "it has gone");
    assert.equal(await failure(removePayout({ payoutId: again, undo: false, by: aryan, now: day(12) })), "ok");

    const { auditId } = await h.run(tellReferrer({ referrerId: id, owedPaise: 10_000_00, by: aryan, now: day(13) }));
    await h.run(untellReferrer({ auditId, by: aryan, now: day(13, 4) }));
    assert.equal((await one(id)).told, null);
    assert.equal(await failure(tellReferrer({ referrerId: id, owedPaise: 10_000_00, by: mayank, now: day(13) })), "EditRefused", "mayank has no address to answer");
  });

  test("what they've earned is emailed once, however many people press it, and again only when there is something new to say", async () => {
    const id = await add("Tell Once");
    const p = await fromSite(id);
    await pay(p, await bill(p, 50_000_00), 50_000_00);
    await send(day(10));
    const tell = (now: Date, owedPaise = 10_000_00) => tellReferrer({ referrerId: id, owedPaise, by: aryan, now });
    const got = () => h.sent.filter((m) => m.to[0] === "tellonce@friend.test").length;
    assert.deepEqual((await Promise.all([failure(tell(day(10))), failure(tell(day(10)))])).sort(), ["StaleEdit", "ok"]);
    assert.equal(await failure(tell(day(10, 2))), "StaleEdit", "one is on its way");
    await send(day(10, 11));
    assert.equal(await failure(tell(day(10, 60))), "StaleEdit", "they were told today");
    await send(day(10, 90));
    assert.equal(got(), 1);

    // the invoice's own emails out of the way, so the refusal below is for the referrer's
    await pay(p, await bill(p, 5_000_00, day(10, 100)), 5_000_00, { d: 10 });
    await send(day(10, 200));
    h.answers.push(422);
    await h.run(tell(day(10, 300), 11_000_00));
    await send(day(10, 311));
    assert.equal((await one(id)).told?.email, "failed");
    assert.equal(await failure(tell(day(10, 400), 11_000_00)), "ok", "the last one never went");
    await send(day(10, 411));
    assert.equal(await failure(tell(day(12), 11_000_00)), "ok", "another day");
    await send(day(12, 11));
    assert.equal(got(), 3);
  });

  test("paid before the email went, nothing says they were told", async () => {
    const id = await add("Paid First");
    const p = await fromSite(id);
    await pay(p, await bill(p, 50_000_00), 50_000_00);
    await send(day(10));
    await h.run(tellReferrer({ referrerId: id, owedPaise: 10_000_00, by: aryan, now: day(10) }));
    await h.run(payoutOf(id, 10_000_00, {}, { now: day(10, 3) }));
    await send(day(10, 11));
    assert.equal(h.sent.filter((m) => m.to[0] === "paidfirst@friend.test").length, 0);
    const r = await one(id);
    assert.equal(r.told, null);
    assert.ok(!r.activity.some((a) => a.text.includes("emailed")), "nor does their activity");
  });

  test("nobody refers themselves by their email either", async () => {
    const id = await add("Asha Self", { email: "asha@self.test" });
    const own = await fromSite(null, { email: "Asha@Self.test", company: "Self" });
    assert.equal(await failure(tagProject({ projectId: own, from: null, to: id, by: aryan })), "EditRefused");
    assert.ok(!(await h.run(loadSource(own)))?.referrers.some((r) => r.id === id), "nor are they offered");
    const other = await add("Bela Self", { email: "bela@friend.test" });
    await h.run(tagProject({ projectId: own, from: null, to: other, by: aryan }));
    const from = { ...noReferrer, name: "Bela Self", email: "bela@friend.test" };
    await h.run(editReferrer({ id, from: { ...noReferrer, name: "Asha Self", email: "asha@self.test" }, to: { ...noReferrer, name: "Asha Self" }, by: aryan }));
    assert.equal(await failure(editReferrer({ id: other, from, to: { ...from, email: "ASHA@self.test" }, by: aryan })), "EditRefused");
    assert.equal(await failure(editReferrer({ id: other, from, to: { ...from, email: "bela@elsewhere.test" }, by: aryan })), "ok");
  });

  test("an invoice and the Referrals page agree on who earns once the tagged request is spam", async () => {
    const id = await add("Spam Case");
    const first = await fromSite(id, { email: "x@spamcase.test", company: "Spamcase" });
    const second = await fromSite(null, { email: "x@spamcase.test", company: "Spamcase", now: day(1) });
    const i = await bill(second, 10_000_00);
    await pay(second, i, 10_000_00);
    assert.equal((await h.run(loadInvoiceReferral(await invoiceOf(second, i)))).referrer?.id, id);
    await db.update(request).set({ spamAt: day(6) }).where(eq(request.projectId, first));
    assert.equal(owedTo(await one(id)), 0);
    assert.equal((await h.run(loadInvoiceReferral(await invoiceOf(second, i)))).referrer, null);
  });

  test("a cost noted after the payout leaves them ahead, and the next share makes it up", async () => {
    const id = await add("Ira Sen");
    const p = await fromSite(id);
    const i = await bill(p, 50_000_00);
    await pay(p, i, 50_000_00);
    await h.run(payoutOf(id, 10_000_00));
    const { costId } = await h.run(addCost({ invoiceId: i, label: "Contractor", paise: 5_000_00, by: aryan, now: day(12) }));
    assert.deepEqual([owedTo(await one(id)), groupOf(await one(id))], [-1_000_00, "paid"]);
    const next = await bill(p, 20_000_00, day(12));
    await pay(p, next, 20_000_00, { d: 13 });
    assert.equal(owedTo(await one(id)), 3_000_00);
    await h.run(removeCost({ costId, by: aryan, now: day(14) }));
    assert.equal(await failure(removeCost({ costId, by: aryan, now: day(14) })), "EditRefused");
    assert.equal(owedTo(await one(id)), 4_000_00);
    const { invoiceId: draft } = await h.run(createDraft({ projectId: p, bills: { lines: [{ description: "More", amountPaise: 1_00 }] }, poNumber: "", by: aryan, now: day(14) }));
    assert.equal(await failure(addCost({ invoiceId: draft, label: "Hosting", paise: 1_00, by: aryan })), "EditRefused", "a draft can still be deleted");
  });

  test("credit is a credit note on their own invoice, whole and once", async () => {
    const own = await fromSite(null, { email: "k@parflow.test", company: "Parflow" });
    const clientId = (await projectRow(own))?.clientId ?? "";
    assert.equal(await failure(addReferrer({ details: { ...noReferrer, name: "K", takes: "credit" }, by: aryan })), "EditRefused", "credit needs a client");
    const id = await add("Parag Oza", { clientId, takes: "credit" });
    const p = await fromSite(id);
    await pay(p, await bill(p, 1_00_000_00), 1_00_000_00);
    const theirs = await bill(own, 60_000_00);
    const { number } = await credit(own, theirs, 15_000_00, day(9));
    const { number: elsewhere } = await credit(p, await bill(p, 30_000_00, day(9)), 15_000_00, day(9));
    assert.deepEqual((await one(id)).credits.map((c) => c.number), [number]);
    const as = (reference: string, paise = 15_000_00, owedPaise = 20_000_00) => payoutOf(id, owedPaise, { paise, method: "credit", reference });
    assert.equal(await failure(as(elsewhere)), "EditRefused", "someone else's credit note");
    assert.equal(await failure(as("CN-26-27/999")), "EditRefused");
    assert.equal(await failure(as(number, 10_000_00)), "EditRefused", "part of one");
    assert.equal(await failure(as(number)), "ok");
    assert.equal(await failure(as(number, 5_000_00, 5_000_00)), "EditRefused", "twice");
    const r = await one(id);
    assert.deepEqual([owedTo(r), r.credits, r.payouts[0]?.reference], [5_000_00, [], number]);
  });

  test("a handover gets a client their link, the same one each time, and none once it has ended", async () => {
    const p = await fromSite(null, { email: "priya@handover.test", company: "Handover" });
    const clientId = (await projectRow(p))?.clientId ?? "";
    const ensure = (by: Editor | null = aryan) => db.transaction((tx) => ensureReferrerFor(tx, clientId, by, day(3)));
    const [a, b] = await Promise.all([ensure(), ensure(null)]);
    assert.ok(a);
    assert.deepEqual(a, b);
    const r = await one(a.id);
    assert.deepEqual([r.name, r.clientId, r.takes, r.email], ["Priya Shetty", clientId, "credit", "priya@handover.test"]);
    await h.run(endReferrer({ id: a.id, ended: true, by: aryan }));
    assert.equal(await ensure(), null);
    const known = await add("Asha Rao", { email: "asha@known.test" });
    const q = await fromSite(null, { email: "Asha@Known.test", company: "Known" });
    assert.deepEqual(await db.transaction(async (tx) => ensureReferrerFor(tx, (await projectRow(q))?.clientId ?? "", aryan)), { id: known }, "the same person by their email");
    assert.equal((await db.select().from(client).where(eq(client.id, clientId))).length, 1);
  });

  test("every write is in the audit, with who made it", async () => {
    const actions = new Set((await db.select({ action: audit.action }).from(audit).where(eq(audit.crewId, "aryan"))).map((a) => a.action));
    for (const a of ["add referrer", "edit referrer", "end referrer", "reopen referrer", "outside cost", "remove outside cost", "payout", "undo payout", "remove payout", "tell referrer", "undo tell referrer", "resend to referrer"]) assert.ok(actions.has(a), a);
    const [tagged] = await db.select().from(audit).where(and(eq(audit.crewId, "mayank"), eq(audit.action, "refer"))).orderBy(desc(audit.id)).limit(1);
    assert.equal(tagged?.after.referrerId, null);
  });
});
