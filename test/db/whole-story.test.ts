// One project from the phone call to the handover on a real Postgres, in the order real people do it, across every part of
// the platform: request, proposal, signature, work, updates, a priced change, invoices, files, handover, quote and close. The
// parts have tests of their own; this one is that they agree with each other. Run: `pnpm test:db` (needs Docker).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { eq } from "drizzle-orm";
import { answerChange, saveChange, setChangeDone } from "@/lib/changes/write";
import { readProjectChanges } from "@/lib/changes/load";
import { loadPipeline } from "@/lib/db/pipeline";
import { loadPortalProject } from "@/lib/db/portal";
import { activity, crew, handover, outbox, message, project, referrer } from "@/lib/db/schema";
import { isReady } from "@/lib/handover/handover";
import { readHandover } from "@/lib/handover/load";
import { answerQuote, openHandover, saveFile, saveHandover } from "@/lib/handover/write";
import { loadInbox } from "@/lib/inbox/load";
import { replyToClient } from "@/lib/inbox/write";
import { noBilling, noBusiness } from "@/lib/invoices/details";
import { loadProjectInvoices } from "@/lib/invoices/load";
import { owed } from "@/lib/invoices/status";
import { createDraft, issueInvoice, recordPayment, saveBilling, saveBusiness } from "@/lib/invoices/write";
import { enqueueDue } from "@/lib/jobs/due";
import { drain } from "@/lib/jobs/outbox";
import { handlers } from "@/lib/jobs/tick";
import { settle } from "@/lib/platform/desk";
import { istDate } from "@/lib/platform/format";
import { readDesk } from "@/lib/projects/desk-load";
import { sayToCrew } from "@/lib/projects/desk-write";
import { isDone, stepWord } from "@/lib/platform/pipeline";
import { waitingOn } from "@/lib/platform/waiting";
import { editProject, type Editor } from "@/lib/projects/edit";
import type { Content } from "@/lib/proposals/content";
import { loadProposal } from "@/lib/proposals/load";
import { acceptProposal, askAbout, saveDraft, sendProposal, startDraft } from "@/lib/proposals/write";
import { addRequest } from "@/lib/requests/add";
import { readProjectWork } from "@/lib/work/load";
import { approvePhase, askApproval, postUpdate, sendNeed, setNeedReceived, startWork } from "@/lib/work/write";
import { startHarness } from "./harness";

const aryan: Editor = { id: "aryan", name: "Aryan", initials: "AK" };
const mayank: Editor = { id: "mayank", name: "Mayank", initials: "MK" };
/** a moment in India, 2026 */
const ist = (day: string, time = "12:00:00") => new Date(`2026-${day}T${time}+05:30`);
const email = "meera@tidepool.test";

const tidepool = (from: Content): Content => ({
  ...from,
  title: "Class booking site",
  intro: "Parents book swimming classes on WhatsApp today.",
  phases: [
    { id: "design", name: "Design", startIso: "2026-10-05", endIso: "2026-10-16", note: "", lines: [{ id: "screens", title: "Screens", note: "", pricePaise: 1_00_000_00 }] },
    { id: "build", name: "Build", startIso: "2026-10-19", endIso: "2026-11-13", note: "", lines: [{ id: "booking", title: "Class booking", note: "Pay at the pool.", pricePaise: 3_00_000_00 }] },
  ],
  needs: [{ id: "timetable", label: "Class timetable", dateIso: "2026-10-07" }],
  validUntilIso: "2026-10-20",
});

let h: Awaited<ReturnType<typeof startHarness>>;
before(async () => {
  h = await startHarness();
});
after(async () => {
  await h?.stop();
});

test("one project, from the call to the handover", async () => {
  const db = await h.db();
  await db.update(crew).set({ email: "aryan@blank.test" }).where(eq(crew.id, "aryan"));
  await db.update(crew).set({ email: "mayank@blank.test" }).where(eq(crew.id, "mayank"));
  await h.run(saveBusiness({ rev: 0, details: { ...noBusiness, legalName: "Name Surname", address: "12 Example Road, Pune 411000", accountName: "NAME SURNAME", bank: "Example Bank", account: "000000000000", ifsc: "EXMP0000000", upi: "name@examplebank" }, nextSeq: null, by: aryan }));

  /** Subjects of what a minute of ticks at `now` sent to Meera. */
  const mailed = async (now: Date) => {
    const from = h.sent.length;
    await h.run(enqueueDue(now));
    await h.run(drain(handlers, { now: () => now }));
    return h.sent.slice(from).filter((m) => m.to.includes(email) || m.to.includes("accounts@tidepool.test")).map((m) => m.subject);
  };

  // 1. she calls; Aryan writes it down
  const { projectId: id } = await h.run(addRequest({ request: { name: "Meera Nair", company: "Tidepool", email, details: "Book swimming classes online", source: "Call", referrer: "" }, by: aryan, now: ist("09-28") }));
  const who = { projectId: id, email };
  const p = async () => {
    const [row] = await db.select().from(project).where(eq(project.id, id));
    if (!row) throw new Error("no project");
    return row;
  };
  const rev = async () => (await p()).rev;
  const row = async (now: Date) => {
    const r = (await h.run(loadPipeline(istDate(now)))).rows.find((x) => x.id === id);
    if (!r) throw new Error("no row");
    return r;
  };
  const books = async (now: Date) => {
    const b = await h.run(loadProjectInvoices(id, now));
    if (!b) throw new Error("no books");
    return b;
  };
  const hers = async (now: Date) => h.run(loadPortalProject(id, { kind: "client", email }, now));
  /** the Client page's two columns, by title: ours, then hers */
  const cards = async (now: Date) => {
    const work = await readProjectWork(db, id);
    const item = (await h.run(loadInbox(now))).items.find((i) => i.id === id && !i.answered);
    const ending = { ready: isReady(work, (await p()).launchedOn, istDate(now)), handover: await readHandover(db, id, istDate(now)) };
    const { onUs, onClient } = waitingOn(await row(now), item, (await books(now)).invoices, istDate(now), true, work, await readProjectChanges(db, id), ending);
    return [onUs.map((c) => c.title), onClient.map((c) => c.title)];
  };
  assert.equal((await row(ist("09-28"))).step, "request");
  assert.equal(await hers(ist("09-29")), null, "nothing is hers to see yet");

  // 2. the proposal, a question about it, the answer, and her signature
  await h.run(startDraft({ projectId: id, by: aryan, now: ist("09-29") }));
  const draft = await h.run(loadProposal(id));
  assert.ok(draft?.draft);
  const { draftRev } = await h.run(saveDraft({ projectId: id, draftRev: draft.draftRev, content: tidepool(draft.draft), by: aryan, now: ist("09-29") }));
  await h.run(sendProposal({ projectId: id, draftRev, note: "Here it is.", by: aryan, now: ist("09-30") }));
  assert.equal((await mailed(ist("09-30", "12:00:11"))).length, 1);
  assert.equal((await row(ist("09-30", "13:00:00"))).step, "proposal");
  await h.run(askAbout({ projectId: id, email, kind: "question", anchor: null, body: "Can parents pay online?", now: ist("10-01") }));
  await h.run(replyToClient({ projectId: id, body: "Not in this version. It would be a change.", after: null, by: aryan, now: ist("10-01", "13:00:00") }));
  await mailed(ist("10-01", "13:00:11"));
  await h.run(acceptProposal({ projectId: id, email, version: 1, plan: "fixed", signerName: "Meera Nair", company: "Tidepool Pvt. Ltd.", poNumber: "", signature: "M10 20 L30 40 L50 20", now: ist("10-02") }));
  assert.deepEqual([(await row(ist("10-02"))).step, (await p()).valuePaise], ["accepted", 4_00_000_00]);

  // 3. the first invoice, drafted by her signature, issued and paid
  await h.run(saveBilling({ projectId: id, rev: (await books(ist("10-02"))).billing.rev, details: { ...noBilling, name: "Tidepool Pvt. Ltd.", address: "3 Example Lane, Kochi", email: "accounts@tidepool.test", tdsPct: 0 }, by: aryan, now: ist("10-02") }));
  const issueAndPay = async (invoiceId: number, day: string) => {
    const b = await books(ist(day));
    const inv = b.invoices.find((i) => i.id === invoiceId);
    assert.ok(inv);
    await h.run(issueInvoice({ invoiceId, seen: { rev: inv.rev, businessRev: b.business.rev, billingRev: b.billing.rev, number: b.next.invoice }, by: aryan, now: ist(day) }));
    assert.equal((await mailed(ist(day, "12:00:11"))).length, 1, "the invoice");
    const issued = (await books(ist(day))).invoices.find((i) => i.id === invoiceId);
    assert.ok(issued);
    await h.run(recordPayment({ invoiceId, paid: { receivedPaise: owed(issued), tdsPaise: 0, receivedOn: `2026-${day}`, method: "UPI", reference: `UPI-${invoiceId}` }, receipt: true, owedPaise: owed(issued), by: aryan, now: ist(day, "15:00:00") }));
    assert.equal((await mailed(ist(day, "15:00:11"))).length, 1, "the receipt");
    return issued.totalPaise;
  };
  const [first] = (await books(ist("10-02"))).invoices;
  assert.ok(first);
  let paid = await issueAndPay(first.id, "10-03");

  // 4. work: started, the timetable arrives, an update, and she approves Design
  await h.run(startWork({ projectId: id, rev: await rev(), by: mayank, now: ist("10-05") }));
  await h.run(sendNeed({ ...who, needId: "timetable", note: "https://drive.example.com/timetable", now: ist("10-06") }));
  await h.run(setNeedReceived({ projectId: id, rev: await rev(), needId: "timetable", received: true, by: mayank, now: ist("10-06", "13:00:00") }));
  await h.run(postUpdate({ projectId: id, rev: await rev(), phaseId: "design", health: "atrisk", body: "Two more screens. Design ends on Monday.", movedTo: "2026-10-19", by: mayank, now: ist("10-14") }));
  assert.deepEqual(await mailed(ist("10-14", "12:00:11")), ["Design is at risk, now ends 19 Oct"]);
  await h.run(askApproval({ projectId: id, rev: await rev(), phaseId: "design", by: mayank, now: ist("10-19") }));
  assert.deepEqual(await mailed(ist("10-19", "12:00:11")), ["Design is ready for you to approve"]);
  await h.run(approvePhase({ ...who, phaseId: "design", now: ist("10-20") }));
  assert.equal((await row(ist("10-20"))).phase, "Phase 2 of 2, Build");

  // 5. she wants online payment after all: priced, accepted, done and billed on its own
  await h.run(sayToCrew({ ...who, about: "Build", body: "We do want online payment.", now: ist("10-22") }));
  // priced from her message, which is what answers it
  const asked = (await db.select({ id: message.id }).from(message).where(eq(message.projectId, id)).orderBy(message.id)).at(-1)!;
  const change = await h.run(saveChange({ projectId: id, of: null, messageId: asked.id, fields: { title: "Online payment", body: "Parents pay by UPI or card when they book.", lineId: "booking", pricePaise: 60_000_00, days: 5 }, send: true, by: aryan, now: ist("10-22", "14:00:00") }));
  assert.deepEqual(await mailed(ist("10-22", "14:00:11")), ["Online payment, ₹60,000"]);
  await h.run(answerChange({ ...who, id: change.id, accept: true, toIso: "2026-11-18", now: ist("10-23") }));
  assert.deepEqual([(await p()).valuePaise, (await p()).dueOn, (await p()).ball], [4_60_000_00, "2026-11-18", "us"]);
  const [accepted] = await readProjectChanges(db, id);
  assert.ok(accepted);
  await h.run(setChangeDone({ id: change.id, rev: accepted.rev, done: true, by: mayank, now: ist("11-16") }));

  // 6. a file, and the last phase
  await h.run(saveFile({ projectId: id, of: null, fields: { label: "Source code", url: "https://github.com/tidepool/site", phaseId: "build" }, by: mayank, now: ist("11-17") }));
  await h.run(askApproval({ projectId: id, rev: await rev(), phaseId: "build", by: mayank, now: ist("11-18") }));
  await mailed(ist("11-18", "12:00:11"));
  assert.equal((await hers(ist("11-18", "13:00:00")))?.handover, null);
  await h.run(approvePhase({ ...who, phaseId: "build", now: ist("11-19") }));
  assert.ok((await cards(ist("11-19", "13:00:00")))[0]?.includes("Handover"));

  // her pages and ours tell the same story, a line for each thing that happened
  const told = await Promise.all(
    ([{ kind: "crew", priced: true }, { kind: "client", settled: ist("11-19", "12:59:50") }] as const).map(async (viewer) => {
      const stored = await readDesk(db, id, viewer, ist("11-19", "13:00:00"));
      assert.ok(stored);
      const d = settle({ facts: stored.facts, money: null, changes: stored.changes, record: null, todayIso: "2026-11-19" }, stored.deeds);
      return { strands: d.strands.map((s) => `${s.title}, ${s.stage}`), live: d.liveIso, open: d.open.length, turns: d.turns.length, lines: d.history.length, unplaced: d.history.filter((c) => c.who.startsWith("by-")) };
    }),
  );
  const lines = await db.select({ id: activity.id }).from(activity).where(eq(activity.projectId, id));
  const story = { strands: ["Design, in", "Build, in", "Online payment, in"], live: "2026-11-19", open: 0, turns: 0, unplaced: [] };
  assert.deepEqual(told[0], { ...story, lines: lines.length });
  assert.deepEqual({ ...told[1], lines: 0 }, { ...story, lines: 0 });

  // 7. everything that is left to bill
  const { billables } = (await books(ist("11-19"))).toBill;
  assert.ok(billables.some((b) => b.paymentId === `change:${change.id}`));
  for (const [i, b] of billables.entries()) {
    const made = await h.run(createDraft({ projectId: id, bills: { paymentId: b.paymentId }, poNumber: "", by: aryan, now: ist("11-19") }));
    paid += await issueAndPay(made.invoiceId, `11-${20 + i}`);
  }
  assert.equal(paid, 4_60_000_00, "what they agreed to is what they paid");
  assert.deepEqual((await books(ist("11-28"))).toBill.billables, []);

  // 8. the handover, the quote in her own words, and done
  await h.run(saveHandover({ projectId: id, rev: null, fields: { letter: "Hi Meera,\n\nThank you.", docUrl: "https://docs.example.com/tidepool", quote: "Parents book in a minute.", quoteName: "Meera Nair", quoteRole: "Founder, Tidepool" }, send: true, by: aryan, now: ist("11-30") }));
  assert.deepEqual(await mailed(ist("11-30", "12:00:11")), ["Thank you, Meera"]);
  assert.deepEqual(await cards(ist("11-30", "13:00:00")), [["Handed over"], ["Meera's yes to the quote"]]);
  await h.run(openHandover({ ...who, now: ist("12-01") }));
  const page = await hers(ist("12-01"));
  assert.deepEqual([page?.files.map((f) => f.label), page?.handover?.docUrl, page?.handover?.quote.words], [["Source code"], "https://docs.example.com/tidepool", "Parents book in a minute."]);
  assert.equal((await db.select().from(referrer).where(eq(referrer.id, page?.handover?.link?.id ?? "")))[0]?.email, email);
  await h.run(answerQuote({ ...who, rev: page?.handover?.rev ?? -1, approve: { quote: "Parents book in a minute, and I sleep.", quoteName: "Meera Nair", quoteRole: "Founder, Tidepool" }, now: ist("12-01", "12:10:00") }));
  assert.equal((await db.select().from(handover).where(eq(handover.projectId, id)))[0]?.quoteApprovedAt?.getTime(), ist("12-01", "12:10:00").getTime());
  assert.equal((await h.run(loadInbox(ist("12-01", "13:00:00")))).items.find((i) => i.id === id)?.line, "Meera approved the quote");
  await h.run(editProject({ projectId: id, rev: await rev(), change: { kind: "close" }, by: aryan, now: ist("12-02") }));
  const last = await row(ist("12-02"));
  assert.deepEqual([isDone(last), stepWord(last)], [true, "Done"]);
  const after = await hers(ist("12-10"));
  assert.deepEqual([after?.step, after?.files.length, after?.handover?.quote.state], ["closed", 1, "approved"], "it stays hers");

  // nothing went that nobody pressed, and nothing is stuck
  assert.deepEqual(await mailed(ist("12-31", "11:00:00")), []);
  assert.deepEqual((await db.select({ key: outbox.key, doneAt: outbox.doneAt }).from(outbox)).filter((j) => !j.doneAt), []);
});
