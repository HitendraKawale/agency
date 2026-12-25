// The end of a project on a real Postgres, as the crew and the client do it (lib/handover/write.ts): files, the letter, the
// quote and closing it, with what each side sees and is emailed on the way. Run: `pnpm test:db` (needs Docker).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { and, eq } from "drizzle-orm";
import { Effect } from "effect";
import type { Database, Db } from "@/lib/db/db";
import { loadPipeline } from "@/lib/db/pipeline";
import { loadPortalProject } from "@/lib/db/portal";
import { activity, audit, crew, deliverable, handover, outbox, project, referrer } from "@/lib/db/schema";
import type { HandoverFields } from "@/lib/handover/handover";
import { readFiles, readHandover } from "@/lib/handover/load";
import { answerQuote, openHandover, remindQuote, resendHandover, saveDoc, saveFile, saveHandover, saveQuote, undoFile, undoHandover } from "@/lib/handover/write";
import { loadInbox } from "@/lib/inbox/load";
import type { Mailer } from "@/lib/jobs/mail";
import { drain } from "@/lib/jobs/outbox";
import { handlers } from "@/lib/jobs/tick";
import { istDate } from "@/lib/platform/format";
import { isDone, rowGlyph } from "@/lib/platform/pipeline";
import { editProject, type Editor } from "@/lib/projects/edit";
import type { Content } from "@/lib/proposals/content";
import { loadProposal } from "@/lib/proposals/load";
import { acceptProposal, saveDraft, sendProposal, startDraft } from "@/lib/proposals/write";
import { endReferrer } from "@/lib/referrals/write";
import { addRequest } from "@/lib/requests/add";
import { recordApproval, startWork } from "@/lib/work/write";
import { startHarness } from "./harness";

const aryan: Editor = { id: "aryan", name: "Aryan", initials: "AK" };
const mayank: Editor = { id: "mayank", name: "Mayank", initials: "MK" };
/** a moment in India, 2026 */
const ist = (day: string, time = "12:00:00") => new Date(`2026-${day}T${time}+05:30`);
const LETTER: HandoverFields = { letter: "Hi Priya,\n\nThe site is yours.", docUrl: "https://docs.example.com/handover", quote: "Patients book their own slots now.", quoteName: "Dr. Priya Shetty", quoteRole: "Director" };
const YES = { quote: LETTER.quote, quoteName: LETTER.quoteName, quoteRole: LETTER.quoteRole };

const lumen = (from: Content): Content => ({
  ...from,
  title: "Booking site",
  intro: "Half the calls to your front desk are people asking for a slot.",
  phases: [{ id: "build", name: "Build", startIso: "2026-10-06", endIso: "2026-11-29", note: "", lines: [{ id: "flow", title: "Booking flow", note: "", pricePaise: 3_00_000_00 }] }],
  needs: [],
  validUntilIso: "2026-10-10",
});

describe("the handover on Postgres", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let db: Database;
  let seq = 0;

  const p = async (id: string) => {
    const [row] = await db.select().from(project).where(eq(project.id, id));
    if (!row) throw new Error(`no project ${id}`);
    return row;
  };
  const stored = async (id: string) => {
    const [row] = await db.select().from(handover).where(eq(handover.projectId, id));
    if (!row) throw new Error(`no handover ${id}`);
    return row;
  };
  const row = async (id: string, now: Date) => (await h.run(loadPipeline(istDate(now)))).rows.find((x) => x.id === id);
  const seen = async (who: { projectId: string; email: string }, now: Date) => h.run(loadPortalProject(who.projectId, { kind: "client", email: who.email }, now));
  const news = async (id: string, now: Date) => (await h.run(loadInbox(now))).items.find((i) => i.id === id && !i.answered);
  const drainAt = (now: Date) => h.run(drain(handlers, { now: () => now }));
  const failure = <A, E extends { _tag: string }>(e: Effect.Effect<A, E, Db | Mailer>) => h.run(e.pipe(Effect.as("ok"), Effect.catch((x: E) => Effect.succeed(x._tag))));
  const refused = async (what: string, e: Effect.Effect<unknown, { _tag: string }, Db | Mailer>) => assert.equal(await failure(e), "EditRefused", what);

  /** Priya's project with its work on; `finished` when its only phase is approved */
  const working = async (finished = true) => {
    const email = `priya${++seq}@lumen.test`;
    const now = ist("10-01");
    const { projectId } = await h.run(addRequest({ request: { name: "Dr. Priya Shetty", company: `Lumen ${seq}`, email, details: "Patients book by phone", source: "Call", referrer: "" }, by: aryan, now }));
    await h.run(startDraft({ projectId, by: aryan, now }));
    const r = await h.run(loadProposal(projectId));
    if (!r?.draft) throw new Error("no draft");
    const { draftRev } = await h.run(saveDraft({ projectId, draftRev: r.draftRev, content: lumen(r.draft), by: aryan, now }));
    await h.run(sendProposal({ projectId, draftRev, note: "Here it is.", by: aryan, now }));
    await h.run(acceptProposal({ projectId, email, version: 1, plan: "fixed", signerName: "Dr. Priya Shetty", company: "Lumen", poNumber: "", signature: "M10 20 L30 40 L50 20", now: ist("10-02") }));
    await h.run(startWork({ projectId, rev: (await p(projectId)).rev, by: aryan, now: ist("10-06") }));
    if (finished) await h.run(recordApproval({ projectId, rev: (await p(projectId)).rev, phaseId: "build", by: aryan, now: ist("11-28") }));
    await drainAt(ist("11-28", "12:01:00"));
    return { projectId, email };
  };
  const sent = async (over: Partial<HandoverFields> = {}) => {
    const who = await working();
    await h.run(saveHandover({ projectId: who.projectId, rev: null, fields: { ...LETTER, ...over }, send: true, by: aryan, now: ist("12-01") }));
    await drainAt(ist("12-01", "12:00:11"));
    return who;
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

  test("from the first file to a quote she approves in her own words, and a project that is done", async () => {
    const who = await working(false);
    const { projectId: id } = who;
    // a file while the work is on; she has it once it can't be taken back
    const repo = await h.run(saveFile({ projectId: id, of: null, fields: { label: "Source code", url: "https://github.com/lumen/site", phaseId: "build" }, by: mayank, now: ist("11-01") }));
    assert.deepEqual((await seen(who, ist("11-01", "12:00:05")))?.files, []);
    assert.deepEqual((await seen(who, ist("11-01", "12:00:11")))?.files.map((f) => [f.label, f.phaseId]), [["Source code", "build"]]);
    await refused("the work isn't finished", saveHandover({ projectId: id, rev: null, fields: LETTER, send: false, by: aryan, now: ist("11-01") }));
    await h.run(recordApproval({ projectId: id, rev: (await p(id)).rev, phaseId: "build", by: aryan, now: ist("11-28") }));

    // a draft only the crew has
    const draft = await h.run(saveHandover({ projectId: id, rev: null, fields: { ...LETTER, letter: "Hi" }, send: false, by: mayank, now: ist("12-01") }));
    assert.equal((await seen(who, ist("12-01", "13:00:00")))?.handover, null);
    assert.equal((await db.select().from(referrer).where(eq(referrer.email, who.email))).length, 0);
    assert.equal(await failure(saveHandover({ projectId: id, rev: null, fields: LETTER, send: true, by: aryan, now: ist("12-01") })), "StaleEdit", "Mayank has a draft");

    // sent, taken back and sent again
    const ball = (await p(id)).ball;
    const first = await h.run(saveHandover({ projectId: id, rev: draft.rev, fields: LETTER, send: true, by: aryan, now: ist("12-02") }));
    assert.equal((await seen(who, ist("12-02", "12:00:05")))?.handover, null, "not while Aryan can take it back");
    await refused("nor can she open it", openHandover({ ...who, now: ist("12-02", "12:00:05") }));
    await refused("it isn't Mayank's", undoHandover({ projectId: id, by: mayank, now: ist("12-02", "12:00:05") }));
    await h.run(undoHandover({ projectId: id, by: aryan, now: ist("12-02", "12:00:06") }));
    assert.deepEqual([(await stored(id)).sentAt, (await stored(id)).quoteAskedAt, (await stored(id)).letter], [null, null, LETTER.letter]);
    await refused("once", undoHandover({ projectId: id, by: aryan, now: ist("12-02", "12:00:07") }));
    const before = h.sent.length;
    await h.run(saveHandover({ projectId: id, rev: first.rev + 1, fields: LETTER, send: true, by: aryan, now: ist("12-02", "13:00:00") }));
    await drainAt(ist("12-02", "13:00:09"));
    assert.equal(h.sent.length, before);
    await drainAt(ist("12-02", "13:00:11"));
    assert.equal(h.sent.length, before + 1);
    const mail = h.sent.at(-1);
    assert.deepEqual([mail?.to, mail?.subject, mail?.reply_to], [[who.email], "Thank you, Priya", "aryan@blank.test"]);
    for (const part of [/The site is yours/, /docs\.example\.com\/handover/, /github\.com\/lumen\/site/, /blankinterfaces\.com\/r\/dr-priya-shetty/, /Patients book their own slots now/, new RegExp(`/c/${id}/handover`)]) assert.match(mail?.text ?? "", part);
    assert.doesNotMatch(mail?.text ?? "", /₹|went live/);
    assert.equal((await p(id)).ball, ball, "a favour doesn't make the next move hers");
    assert.equal((await p(id)).waitingSince, null);

    // she opens it, once as far as we count
    await h.run(openHandover({ ...who, now: ist("12-03") }));
    await h.run(openHandover({ ...who, now: ist("12-05") }));
    const hers = await seen(who, ist("12-05"));
    assert.deepEqual([hers?.handover?.openedIso, hers?.handover?.quote.state, hers?.handover?.link?.takes], ["2026-12-03", "asked", "credit"]);

    // a reminder a day, and none on the day she was told
    await refused("she heard today", remindQuote({ projectId: id, by: mayank, now: ist("12-02", "18:00:00") }));
    await h.run(remindQuote({ projectId: id, by: mayank, now: ist("12-05") }));
    await refused("twice in a day", remindQuote({ projectId: id, by: aryan, now: ist("12-05", "15:00:00") }));
    await h.run(undoHandover({ projectId: id, by: mayank, now: ist("12-05", "12:00:05") }));
    assert.equal((await stored(id)).quoteAskedAt?.getTime(), ist("12-02", "13:00:00").getTime(), "she is still asked");
    await h.run(remindQuote({ projectId: id, by: mayank, now: ist("12-05", "16:00:00") }));
    await drainAt(ist("12-05", "16:00:11"));
    assert.deepEqual([h.sent.at(-1)?.subject, h.sent.at(-1)?.reply_to], ["Can we quote you?", "mayank@blank.test"]);

    // the project is closed, and reads as done; the quote can still be answered
    await h.run(editProject({ projectId: id, rev: (await p(id)).rev, change: { kind: "close" }, by: aryan, now: ist("12-06") }));
    const done = await row(id, ist("12-06"));
    assert.ok(done && isDone(done));
    assert.deepEqual([done.step, rowGlyph(done), done.activity[0]?.text], ["closed", "done", "Aryan closed it, all done"]);
    const rev = (await stored(id)).rev;
    const own = { quote: "Our front desk is quiet now.", quoteName: "Priya Shetty", quoteRole: "Director, Lumen" };
    assert.equal(await failure(answerQuote({ ...who, rev: rev - 1, approve: own, now: ist("12-07") })), "StaleEdit", "other words than she read");
    await h.run(answerQuote({ ...who, rev, approve: own, now: ist("12-07") }));
    const yes = (await seen(who, ist("12-07", "12:00:01")))?.handover?.quote;
    assert.deepEqual([yes?.state, yes?.words, yes?.name, yes?.role], ["approved", own.quote, own.quoteName, own.quoteRole]);

    // Mayank changes the words: her yes is gone until she gives it again, and Undo brings it back
    const changed = await h.run(saveQuote({ projectId: id, rev: rev + 1, fields: { ...own, quote: "Our desk is quiet." }, ask: true, by: mayank, now: ist("12-08") }));
    assert.equal((await stored(id)).quoteApprovedAt, null);
    assert.equal((await seen(who, ist("12-08", "12:00:05")))?.handover?.quote.state, "none");
    await refused("she can't answer what she can't see", answerQuote({ ...who, rev: changed.rev, approve: null, now: ist("12-08", "12:00:05") }));
    await h.run(undoHandover({ projectId: id, by: mayank, now: ist("12-08", "12:00:06") }));
    assert.deepEqual([(await stored(id)).quote, (await stored(id)).quoteApprovedAt?.getTime()], [own.quote, ist("12-07").getTime()]);
    await h.run(saveQuote({ projectId: id, rev: changed.rev + 1, fields: { ...own, quote: "Our desk is quiet." }, ask: true, by: mayank, now: ist("12-08", "13:00:00") }));
    await drainAt(ist("12-08", "13:00:11"));
    assert.match(h.sent.at(-1)?.text ?? "", /Our desk is quiet/);

    // she says no: the words are deleted, everywhere but in the audit
    await h.run(answerQuote({ ...who, rev: (await stored(id)).rev, approve: null, now: ist("12-09") }));
    const no = await stored(id);
    assert.deepEqual([no.quote, no.quoteName, no.quoteApprovedAt], ["", "", null]);
    assert.deepEqual([(await readHandover(db, id, "2026-12-09"))?.quote.state, (await readHandover(db, id, "2026-12-09"))?.quote.onIso], ["declined", "2026-12-09"]);
    await refused("there is nothing to remind her of", remindQuote({ projectId: id, by: aryan, now: ist("12-10") }));

    const actions = (await db.select({ action: audit.action }).from(audit).where(eq(audit.projectId, id))).map((a) => a.action);
    for (const a of ["file", "draft handover", "send handover", "undo handover", "remind quote", "ask quote"]) assert.ok(actions.includes(a), a);
    assert.ok(repo.added);
  });

  test("the crew hears about her answer in the Inbox while the project is open", async () => {
    const who = await sent();
    await h.run(answerQuote({ ...who, rev: (await stored(who.projectId)).rev, approve: YES, now: ist("12-02") }));
    assert.equal((await news(who.projectId, ist("12-02", "13:00:00")))?.line, "Priya approved the quote");
    const other = await sent();
    await h.run(answerQuote({ ...other, rev: (await stored(other.projectId)).rev, approve: null, now: ist("12-02") }));
    assert.equal((await news(other.projectId, ist("12-02", "13:00:00")))?.line, "Priya said no to the quote");
  });

  test("a live project can be handed over before its last phase is approved, and one that was only closed isn't done", async () => {
    const { projectId: id } = await working(false);
    await db.update(project).set({ launchedOn: "2026-12-01" }).where(eq(project.id, id));
    await refused("not before the day", saveHandover({ projectId: id, rev: null, fields: LETTER, send: true, by: aryan, now: ist("11-30") }));
    await h.run(saveHandover({ projectId: id, rev: null, fields: LETTER, send: true, by: aryan, now: ist("12-01") }));
    await drainAt(ist("12-01", "12:00:11"));
    assert.match(h.sent.at(-1)?.text ?? "", /went live on 1 Dec/);
    const plain = await working();
    await h.run(editProject({ projectId: plain.projectId, rev: (await p(plain.projectId)).rev, change: { kind: "close" }, by: aryan, now: ist("12-06") }));
    const closed = await row(plain.projectId, ist("12-06"));
    assert.ok(closed);
    assert.deepEqual([isDone(closed), rowGlyph(closed), closed.activity[0]?.text], [false, "closed", "Aryan closed it"]);
  });

  test("only her own, shared and open, and only to someone who can be answered", async () => {
    const who = await working();
    const { projectId: id } = who;
    const send = (by = aryan) => saveHandover({ projectId: id, rev: null, fields: LETTER, send: true, by, now: ist("12-01") });
    const change = async (kind: "pause" | "reopen" | "share" | "unshare") => h.run(editProject({ projectId: id, rev: (await p(id)).rev, change: { kind }, by: aryan, now: ist("12-01") }));
    await change("unshare");
    await refused("unshared", send());
    await change("share");
    await change("pause");
    await refused("paused", send());
    await change("reopen");
    await refused("nobody to answer", send({ id: "siddhi", name: "Siddhi", initials: "SD" }));
    await refused("not a web address", saveHandover({ projectId: id, rev: null, fields: { ...LETTER, docUrl: "javascript:alert(1)" }, send: true, by: aryan, now: ist("12-01") }));
    await h.run(send());
    await drainAt(ist("12-01", "12:00:11"));
    const other = await sent();
    const rev = (await stored(id)).rev;
    await refused("another client", answerQuote({ projectId: id, email: other.email, rev, approve: null, now: ist("12-02") }));
    await refused("another client opens it", openHandover({ projectId: id, email: other.email, now: ist("12-02") }));
    assert.equal(await seen({ projectId: id, email: other.email }, ist("12-02")), null);
    await change("unshare");
    await refused("no longer shared", answerQuote({ ...who, rev, approve: YES, now: ist("12-02") }));
    assert.equal((await stored(id)).quoteApprovedAt, null);
  });

  test("a quote left for later is asked on its own, a failed email goes again, and an ended link isn't sent", async () => {
    const early = await sent();
    const [link] = await db.select().from(referrer).where(eq(referrer.email, early.email));
    assert.ok(link);
    const who = await working();
    const { projectId: id } = who;
    // she was a referrer once, and it ended
    const { clientId } = await p(id);
    await db.insert(referrer).values({ id: "priya-ended", name: "Priya", clientId, takes: "credit" });
    await h.run(endReferrer({ id: "priya-ended", ended: true, by: aryan }));
    h.answers.push(422);
    await h.run(saveHandover({ projectId: id, rev: null, fields: { ...LETTER, quote: "", docUrl: "" }, send: true, by: aryan, now: ist("12-01") }));
    await drainAt(ist("12-01", "12:00:11"));
    assert.equal((await readHandover(db, id, "2026-12-01"))?.mailed, "failed");
    await h.run(resendHandover({ projectId: id, by: mayank, now: ist("12-01", "12:05:00") }));
    await drainAt(ist("12-01", "12:05:01"));
    assert.doesNotMatch(h.sent.at(-1)?.text ?? "", /\/r\/|quote you/);
    assert.equal((await seen(who, ist("12-01", "13:00:00")))?.handover?.link, null);

    let rev = (await stored(id)).rev;
    ({ rev } = await h.run(saveQuote({ projectId: id, rev, fields: YES, ask: false, by: aryan, now: ist("12-02") })));
    assert.equal((await seen(who, ist("12-02", "13:00:00")))?.handover?.quote.state, "none", "a draft is ours");
    h.answers.push(422);
    ({ rev } = await h.run(saveQuote({ projectId: id, rev, fields: YES, ask: true, by: aryan, now: ist("12-02", "14:00:00") })));
    await drainAt(ist("12-02", "14:00:11"));
    assert.equal((await readHandover(db, id, "2026-12-02"))?.quote.mailed, "failed");
    const n = h.sent.length;
    await h.run(remindQuote({ projectId: id, by: aryan, now: ist("12-02", "14:05:00") }));
    await drainAt(ist("12-02", "14:05:11"));
    assert.deepEqual([h.sent.length, h.sent.at(-1)?.subject], [n + 1, "Can we quote you?"]);
    ({ rev } = await h.run(saveDoc({ projectId: id, rev, docUrl: "https://docs.example.com/new", by: mayank, now: ist("12-03") })));
    assert.equal((await seen(who, ist("12-03", "13:00:00")))?.handover?.docUrl, "https://docs.example.com/new");

    // answered before the reminder goes: it doesn't
    await h.run(remindQuote({ projectId: id, by: aryan, now: ist("12-04") }));
    await h.run(answerQuote({ ...who, rev, approve: YES, now: ist("12-04", "12:00:05") }));
    const m = h.sent.length;
    await drainAt(ist("12-04", "12:00:11"));
    assert.equal(h.sent.length, m);
  });

  test("the letter has only what can't be taken back any more", async () => {
    const who = await working();
    const { projectId: id } = who;
    const file = (label: string) => ({ label, url: "https://github.com/lumen/site", phaseId: null });
    const add = async (label: string, now: Date) => (await h.run(saveFile({ projectId: id, of: null, fields: file(label), by: aryan, now }))).added;
    await add("Source code", ist("11-29"));
    const wrong = await add("Wrong folder", ist("11-29"));
    const { rev } = await h.run(saveHandover({ projectId: id, rev: null, fields: LETTER, send: true, by: aryan, now: ist("12-01") }));
    await add("Too new", ist("12-01", "12:00:05"));
    await h.run(saveFile({ projectId: id, of: wrong, fields: null, by: aryan, now: ist("12-01", "12:00:05") }));
    await h.run(saveQuote({ projectId: id, rev, fields: { ...YES, quote: "New words." }, ask: true, by: aryan, now: ist("12-01", "12:00:06") }));
    const from = h.sent.length;
    await drainAt(ist("12-01", "12:00:11"));
    const letter = h.sent.at(-1);
    assert.deepEqual([h.sent.length - from, letter?.subject], [1, "Thank you, Priya"]);
    assert.match(letter?.text ?? "", /Source code/);
    assert.doesNotMatch(letter?.text ?? "", /Too new|Wrong folder|New words|quote you/);
    await drainAt(ist("12-01", "12:00:20"));
    assert.deepEqual([h.sent.length - from, h.sent.at(-1)?.subject], [2, "Can we quote you?"]);
    assert.match(h.sent.at(-1)?.text ?? "", /New words/);
  });

  test("a file corrected just after Send is in the letter as she has it, and one taken off isn't", async () => {
    const { projectId: id } = await working();
    const file = (label: string) => ({ label, url: `https://github.com/lumen/${label.toLowerCase()}`, phaseId: null });
    const save = async (of: number | null, label: string | null, now: Date) => (await h.run(saveFile({ projectId: id, of, fields: label === null ? null : file(label), by: aryan, now }))).added;
    const [repo, designs, gone] = [await save(null, "Repo", ist("11-29")), await save(null, "Designs", ist("11-29")), await save(null, "Gone", ist("11-29"))];
    await h.run(saveHandover({ projectId: id, rev: null, fields: LETTER, send: true, by: aryan, now: ist("12-01") }));
    await save(repo, "Fixed", ist("12-01", "12:00:05"));
    // changed twice, and changed then taken off
    const typo = await save(designs, "Figmaa", ist("12-01", "12:00:03"));
    await save(typo, "Figma", ist("12-01", "12:00:06"));
    await save(await save(gone, "Moved", ist("12-01", "12:00:04")), null, ist("12-01", "12:00:07"));
    await drainAt(ist("12-01", "12:00:14"));
    const text = h.sent.at(-1)?.text ?? "";
    assert.match(text, /Repo/);
    assert.match(text, /Designs/);
    assert.doesNotMatch(text, /Fixed|Figma|Gone|Moved/);
  });

  test("a file taken off or corrected before she could see it never reaches her page", async () => {
    const who = await working();
    const { projectId: id } = who;
    const save = async (of: number | null, label: string | null, time: string) => h.run(saveFile({ projectId: id, of, fields: label === null ? null : { label, url: "https://github.com/lumen/site", phaseId: null }, by: aryan, now: ist("12-01", time) }));
    const labels = async (time: string) => (await seen(who, ist("12-01", time)))?.files.map((f) => f.label);
    const wrong = await save(null, "Wrong", "12:00:00");
    const off = await save(wrong.added, null, "12:00:05");
    for (const time of ["12:00:04", "12:00:08", "12:00:11", "12:00:14", "12:00:16"]) assert.deepEqual(await labels(time), [], time);
    // unless taking it off is undone
    await h.run(undoFile({ projectId: id, ...off, by: aryan, now: ist("12-01", "12:00:14") }));
    assert.deepEqual(await labels("12:00:15"), ["Wrong"]);
    await save(wrong.added, null, "12:30:00");
    const typo = await save(null, "Typo", "13:00:00");
    const fixed = await save(typo.added, "Repo", "13:00:06");
    assert.deepEqual([await labels("13:00:11"), await labels("13:00:16")], [[], ["Repo"]]);
    // one she has, changed twice: she keeps it until the second change can't be undone
    const again = await save(fixed.added, "Repoo", "14:00:00");
    const last = await save(again.added, "Repo 2", "14:00:05");
    assert.deepEqual([await labels("14:00:08"), await labels("14:00:12"), await labels("14:00:15")], [["Repo"], ["Repo"], ["Repo 2"]]);
    // changed, then the change taken off
    const third = await save(last.added, "Repo 3", "15:00:00");
    await save(third.added, null, "15:00:05");
    assert.deepEqual([await labels("15:00:12"), await labels("15:00:15")], [["Repo 2"], []]);
  });

  test("a question taken back after the email about the old words went without them sends those words on their own", async () => {
    const { projectId: id } = await working();
    const ask = async (quote: string, by: Editor, time: string) => h.run(saveQuote({ projectId: id, rev: (await stored(id)).rev, fields: { ...YES, quote }, ask: true, by, now: ist("12-01", time) }));
    const undo = (by: Editor, time: string) => h.run(undoHandover({ projectId: id, by, now: ist("12-01", time) }));
    const mails = async (time: string) => {
      const from = h.sent.length;
      await drainAt(ist("12-01", time));
      return h.sent.slice(from).map((m) => [m.subject, /Patients book/.test(m.text), /Second|Third/.test(m.text)]);
    };
    await h.run(saveHandover({ projectId: id, rev: null, fields: LETTER, send: true, by: aryan, now: ist("12-01") }));
    await ask("Second words.", mayank, "12:00:06");
    assert.deepEqual(await mails("12:00:11"), [["Thank you, Priya", false, false]]);
    await undo(mayank, "12:00:13");
    assert.deepEqual(await mails("12:01:00"), [["Can we quote you?", true, false]]);
    assert.deepEqual([(await stored(id)).quote, (await readHandover(db, id, "2026-12-01"))?.quote.mailed], [LETTER.quote, "sent"]);
    // she has been asked now, so taking back another question sends nothing
    await ask("Second words.", mayank, "13:00:00");
    await undo(mayank, "13:00:05");
    assert.deepEqual(await mails("13:01:00"), []);
    // three people: the third's question swallowed the second's email
    await ask("Second words.", mayank, "14:00:00");
    await ask("Third words.", aryan, "14:00:06");
    assert.deepEqual(await mails("14:00:11"), []);
    await undo(aryan, "14:00:13");
    assert.deepEqual(await mails("14:01:00"), [["Can we quote you?", false, true]]);
    // and a reminder
    const day = (time: string) => ist("12-03", time);
    await h.run(remindQuote({ projectId: id, by: mayank, now: day("12:00:00") }));
    await h.run(saveQuote({ projectId: id, rev: (await stored(id)).rev, fields: { ...YES, quote: "Third words." }, ask: true, by: aryan, now: day("12:00:05") }));
    await drainAt(day("12:00:11"));
    await h.run(undoHandover({ projectId: id, by: aryan, now: day("12:00:13") }));
    const from = h.sent.length;
    await drainAt(day("12:01:00"));
    assert.deepEqual(h.sent.slice(from).map((m) => /Second words/.test(m.text)), [true]);
  });

  test("a file being changed or taken off stays on her page until it can't be put back", async () => {
    const who = await working();
    const { projectId: id } = who;
    const file = { label: "Repo", url: "https://github.com/lumen/site", phaseId: null };
    const labels = async (now: Date) => (await seen(who, now))?.files.map((f) => f.label);
    const { added } = await h.run(saveFile({ projectId: id, of: null, fields: file, by: aryan, now: ist("12-01") }));
    const next = await h.run(saveFile({ projectId: id, of: added, fields: { ...file, label: "Repo 2" }, by: aryan, now: ist("12-02") }));
    assert.deepEqual([await labels(ist("12-02", "12:00:03")), (await readFiles(db, id)).map((f) => f.label)], [["Repo"], ["Repo 2"]]);
    assert.deepEqual(await labels(ist("12-02", "12:00:11")), ["Repo 2"]);
    // changed again meanwhile, so the first change can't be taken back on its own
    const third = await h.run(saveFile({ projectId: id, of: next.added, fields: null, by: aryan, now: ist("12-02", "12:00:05") }));
    await refused("changed since", undoFile({ projectId: id, added: next.added, removed: next.removed, by: aryan, now: ist("12-02", "12:00:06") }));
    await h.run(undoFile({ projectId: id, added: third.added, removed: third.removed, by: aryan, now: ist("12-02", "12:00:07") }));
    assert.deepEqual(await labels(ist("12-03")), ["Repo 2"]);
    await h.run(saveFile({ projectId: id, of: next.added, fields: null, by: aryan, now: ist("12-04") }));
    assert.deepEqual([await labels(ist("12-04", "12:00:03")), await labels(ist("12-04", "12:00:11"))], [["Repo 2"], []]);
  });

  test("a file changed or taken off can be put back for ten seconds, by whoever did it", async () => {
    const { projectId: id } = await working();
    const file = { label: "Designs", url: "https://figma.com/file/1", phaseId: null };
    const { added } = await h.run(saveFile({ projectId: id, of: null, fields: file, by: aryan, now: ist("12-01") }));
    assert.ok(added);
    const swapped = await h.run(saveFile({ projectId: id, of: added, fields: { ...file, label: "Figma" }, by: aryan, now: ist("12-01", "13:00:00") }));
    assert.equal(await failure(saveFile({ projectId: id, of: added, fields: null, by: mayank, now: ist("12-01", "13:00:01") })), "StaleEdit");
    await refused("Aryan's", undoFile({ projectId: id, added: swapped.added, removed: swapped.removed, by: mayank, now: ist("12-01", "13:00:02") }));
    await h.run(undoFile({ projectId: id, added: swapped.added, removed: swapped.removed, by: aryan, now: ist("12-01", "13:00:03") }));
    const [back] = await readFiles(db, id);
    assert.deepEqual([back?.label, (await db.select().from(deliverable).where(eq(deliverable.projectId, id)))[0]?.at.getTime()], ["Designs", ist("12-01").getTime()]);
    const gone = await h.run(saveFile({ projectId: id, of: back?.id ?? 0, fields: null, by: aryan, now: ist("12-02") }));
    await refused("too late", undoFile({ projectId: id, added: gone.added, removed: gone.removed, by: aryan, now: ist("12-02", "12:00:11") }));
    assert.deepEqual(await readFiles(db, id), []);
    await refused("a phase it doesn't have", saveFile({ projectId: id, of: null, fields: { ...file, phaseId: "launch" }, by: aryan, now: ist("12-03") }));
    assert.equal((await db.select().from(outbox).where(and(eq(outbox.kind, "handover"), eq(outbox.key, id)))).length, 0);
    assert.equal((await db.select().from(activity).where(and(eq(activity.projectId, id), eq(activity.text, "Aryan changed Figma in the files")))).length, 0);
  });
});
