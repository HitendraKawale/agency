// What goes to clients by itself, on a real Postgres with a clock of its own: quiet projects from day 23 to 90 (lib/chase),
// unpaid invoices (lib/invoices/remind.ts) and monthly costs (lib/costs). Run: `pnpm test:db` (needs Docker).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { and, desc, eq, like } from "drizzle-orm";
import { Effect } from "effect";
import type { Automation } from "@/lib/automation-list";
import { readAutomations, setAutomation } from "@/lib/automations";
import { answerChange, saveChange } from "@/lib/changes/write";
import { nudgeClient, resendWarning, undoNudge } from "@/lib/chase/write";
import { saveCost, setLaunched, undoCost } from "@/lib/costs/write";
import type { Database, Db } from "@/lib/db/db";
import { loadPipeline } from "@/lib/db/pipeline";
import { loadPortalProject, takesAnswers } from "@/lib/db/portal";
import { activity, audit, automation, client, crew, outbox, project, request } from "@/lib/db/schema";
import { loadInbox } from "@/lib/inbox/load";
import { replyToClient, undoReply } from "@/lib/inbox/write";
import { noBilling, noBusiness } from "@/lib/invoices/details";
import { loadProjectInvoices } from "@/lib/invoices/load";
import { remindInvoice, undoRemind } from "@/lib/invoices/remind";
import { owed } from "@/lib/invoices/status";
import { creditInvoice, issueInvoice, recordPayment, saveBilling, saveBusiness } from "@/lib/invoices/write";
import { enqueueDue } from "@/lib/jobs/due";
import type { Mailer } from "@/lib/jobs/mail";
import { drain, UNDO_MS } from "@/lib/jobs/outbox";
import { handlers } from "@/lib/jobs/tick";
import { addDays, istDate } from "@/lib/platform/format";
import { waitingOn } from "@/lib/platform/waiting";
import type { ProjectChange } from "@/lib/projects/change";
import { editProject, type Editor } from "@/lib/projects/edit";
import type { Content } from "@/lib/proposals/content";
import { loadProposal } from "@/lib/proposals/load";
import { acceptProposal, askAbout, saveDraft, sendProposal, startDraft } from "@/lib/proposals/write";
import { addRequest } from "@/lib/requests/add";
import { readSignedLines } from "@/lib/changes/load";
import { readProjectWork } from "@/lib/work/load";
import { approvePhase, askApproval, sendNeed, startWork } from "@/lib/work/write";
import { startHarness } from "./harness";

const aryan: Editor = { id: "aryan", name: "Aryan", initials: "AK" };
const mayank: Editor = { id: "mayank", name: "Mayank", initials: "MK" };
/** a moment in India */
const ist = (day: string, time = "12:00:00") => new Date(`${day}T${time}+05:30`);
/** the day the move becomes the client's */
const D0 = "2026-10-06";
const onDay = (n: number, time?: string) => ist(addDays(D0, n), time);

const lumen = (from: Content): Content => ({
  ...from,
  title: "Booking site",
  intro: "Half the calls to your front desk are people asking for a slot.",
  phases: [
    { id: "discovery", name: "Discovery", startIso: "2026-10-06", endIso: "2026-10-24", note: "", lines: [{ id: "a", title: "Clinic visits", note: "", pricePaise: 90_000_00 }] },
    { id: "build", name: "Build", startIso: "2026-10-28", endIso: "2026-11-29", note: "", lines: [{ id: "b", title: "Booking site", note: "", pricePaise: 3_80_000_00 }] },
  ],
  needs: [{ id: "photos", label: "Clinic photos", dateIso: "2026-10-12" }],
  validUntilIso: "2026-10-10",
});

describe("what goes by itself", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let db: Database;
  let seq = 0;

  const p = async (id: string) => {
    const [row] = await db.select().from(project).where(eq(project.id, id));
    if (!row) throw new Error(`no project ${id}`);
    return row;
  };
  const failure = <A, E extends { _tag: string }>(e: Effect.Effect<A, E, Db | Mailer>) => h.run(e.pipe(Effect.as("ok"), Effect.catch((x: E) => Effect.succeed(x._tag))));
  const edit = async (id: string, change: ProjectChange, now: Date) => h.run(editProject({ projectId: id, rev: (await p(id)).rev, change, by: aryan, now }));
  const row = async (id: string, now: Date) => {
    const r = (await h.run(loadPipeline(istDate(now)))).rows.find((x) => x.id === id);
    if (!r) throw new Error(`no row ${id}`);
    return r;
  };
  const cards = async (id: string, now: Date) => {
    const item = (await h.run(loadInbox(now))).items.find((i) => i.id === id && !i.answered);
    return waitingOn(await row(id, now), item, [], istDate(now), true, await readProjectWork(db, id));
  };
  /** a minute of the real thing at `now`: the emails it sent to `who` */
  const tick = async (now: Date, who: { email: string }) => {
    const from = h.sent.length;
    await h.run(enqueueDue(now));
    await h.run(drain(handlers, { now: () => now }));
    return h.sent.slice(from).filter((m) => m.to.includes(who.email));
  };
  /** a tick at noon on each day from `a` to `b`: which days had an email, and what it was called */
  const days = async (a: number, b: number, who: { email: string }) => {
    const out: string[] = [];
    for (let n = a; n <= b; n++) for (const m of await tick(onDay(n), who)) out.push(`${n} ${m.subject}`);
    return out;
  };
  const turn = (id: Automation, on: boolean, now: Date) => h.run(setAutomation({ id, on, by: aryan, now }));

  /** Priya's project, signed */
  const signed = async () => {
    const email = `priya${++seq}@lumen.test`;
    const now = ist("2026-10-01");
    const { projectId } = await h.run(addRequest({ request: { name: "Dr. Priya Shetty", company: `Lumen Clinics ${seq}`, email, details: "Patients book by phone", source: "Call", referrer: "" }, by: aryan, now }));
    await h.run(startDraft({ projectId, by: aryan, now }));
    const r = await h.run(loadProposal(projectId));
    if (!r?.draft) throw new Error("no draft");
    const { draftRev } = await h.run(saveDraft({ projectId, draftRev: r.draftRev, content: lumen(r.draft), by: aryan, now }));
    await h.run(sendProposal({ projectId, draftRev, note: "Here it is.", by: aryan, now }));
    await h.run(acceptProposal({ projectId, email, version: 1, plan: "fixed", signerName: "Dr. Priya Shetty", company: "Lumen Clinics Pvt. Ltd.", poNumber: "", signature: "M10 20 L30 40 L50 20", now: ist("2026-10-02") }));
    await h.run(drain(handlers, { now: () => ist("2026-10-02", "12:01:00") }));
    return { projectId, email };
  };
  /** at work, and asked on day 0 to approve the first phase */
  const waiting = async () => {
    const who = await signed();
    const { projectId } = who;
    await h.run(startWork({ projectId, rev: (await p(projectId)).rev, by: aryan, now: onDay(0, "10:00:00") }));
    await h.run(askApproval({ projectId, rev: (await p(projectId)).rev, phaseId: "discovery", by: aryan, now: onDay(0) }));
    await h.run(drain(handlers, { now: () => onDay(0, "12:01:00") }));
    return who;
  };

  before(async () => {
    h = await startHarness();
    db = await h.db();
    await db.update(crew).set({ email: "aryan@blank.test" }).where(eq(crew.id, "aryan"));
    await db.update(crew).set({ email: "mayank@blank.test" }).where(eq(crew.id, "mayank"));
  });
  // each test's clients are the only ones the tick writes to
  beforeEach(async () => {
    await db.delete(automation);
    await db.update(project).set({ ball: "us", waitingSince: null, launchedOn: null });
    await db.delete(outbox);
  });
  after(async () => {
    await h?.stop();
  });

  test("off means nothing goes, whatever is due", async () => {
    const who = await waiting();
    await h.run(saveCost({ projectId: who.projectId, of: null, fields: { label: "Vercel", note: "", monthlyPaise: 1_700_00 }, by: aryan, now: onDay(1) }));
    await h.run(setLaunched({ projectId: who.projectId, rev: (await p(who.projectId)).rev, onIso: D0, by: aryan, now: onDay(1) }));
    assert.deepEqual(await days(1, 95, who), []);
    const x = await p(who.projectId);
    assert.deepEqual([x.pausedAt, x.closedAt], [null, null]);
    assert.equal((await row(who.projectId, onDay(29))).flag?.label, "No update in 14 days", "and nothing is announced");
  });

  test("the whole path from day 23 to day 90, in both sides' words", async () => {
    await turn("chase", true, onDay(-1));
    const who = await waiting();
    const { projectId: id } = who;
    assert.deepEqual(await days(1, 22, who), []);
    assert.equal((await row(id, onDay(19))).flag?.label, "No update in 14 days");
    assert.deepEqual((await row(id, onDay(20))).flag, { tone: "attention", label: "Warning in 3 days" });

    assert.deepEqual(await tick(onDay(23, "08:59:00"), who), [], "not before nine");
    const [warned, ...more] = await tick(onDay(23, "09:00:00"), who);
    assert.equal(more.length, 0);
    assert.equal(warned?.subject, "Two things are waiting on you before 5 Nov");
    assert.match(warned?.text ?? "", /Discovery, to approve[\s\S]*Clinic photos/);
    assert.match(warned?.text ?? "", /before 5 Nov, we pause the project that day/);
    assert.equal(warned?.reply_to, "aryan@blank.test");
    assert.deepEqual(await days(23, 29, who), [], "once");

    // the owner sees it coming three days before
    assert.equal((await row(id, onDay(26))).flag?.label, "No update in 14 days");
    assert.deepEqual((await row(id, onDay(27))).flag, { tone: "attention", label: "Pauses in 3 days" });
    const card = (await cards(id, onDay(27))).onUs.find((c) => c.id === `quiet-${id}`);
    assert.deepEqual([card?.title, card?.body], ["Quiet for 27 days", "It pauses on 5 Nov unless Priya answers."]);

    assert.deepEqual((await tick(onDay(30), who)).map((m) => m.subject), ["Booking site is paused"]);
    assert.equal((await row(id, onDay(30))).step, "paused");
    const [line] = await db.select().from(activity).where(eq(activity.projectId, id)).orderBy(desc(activity.id));
    assert.equal(line?.text, "Paused after 30 days without an answer from Priya");
    const [wrote] = await db.select().from(audit).where(eq(audit.projectId, id)).orderBy(desc(audit.id));
    assert.deepEqual([wrote?.action, wrote?.crewId], ["paused for silence", "aryan"], "whoever switched it on");

    // the clock goes on through our own pause
    assert.deepEqual((await row(id, onDay(74))).flag, { tone: "attention", label: "Close warning in 2 days" });
    assert.equal((await cards(id, onDay(74))).onUs[0]?.title, "Quiet for 74 days");
    assert.deepEqual(await days(31, 95, who), ["76 Booking site closes on 4 Jan", "89 Booking site closes on 4 Jan", "90 Booking site is closed"]);
    assert.equal(addDays(D0, 90), "2027-01-04");
    assert.equal((await row(id, onDay(95))).step, "closed");
    const all = h.sent.filter((m) => m.to.includes(who.email));
    for (const m of all) assert.doesNotMatch(`${m.subject} ${m.text}`, /delet|eras|remov/i);
    const kept = await h.run(loadPortalProject(id, { kind: "client", email: who.email }, onDay(95)));
    assert.deepEqual([kept?.step, kept?.work?.phases.length, kept?.proposal?.versions.length], ["closed", 2, 1], "Priya can still read all of it");
  });

  test("any answer stops it, and opens a project we had paused; one the crew paused stays paused", async () => {
    await turn("chase", true, onDay(-1));
    const a = await waiting();
    assert.equal((await days(1, 25, a)).length, 1);
    await h.run(approvePhase({ ...a, phaseId: "discovery", now: onDay(26) }));
    assert.deepEqual(await days(26, 95, a), [], "after an approval the move is ours");
    assert.equal((await p(a.projectId)).pausedAt, null);

    await db.update(project).set({ ball: "us", waitingSince: null });
    const b = await waiting();
    assert.equal((await days(1, 40, b)).length, 2);
    const seen = async (now: Date) => h.run(loadPortalProject(b.projectId, { kind: "client", email: b.email }, now));
    const paused = await seen(onDay(40));
    assert.ok(paused);
    assert.deepEqual([paused.step, paused.quietIso, takesAnswers(paused)], ["paused", addDays(D0, 30), true]);
    await h.run(approvePhase({ ...b, phaseId: "discovery", now: onDay(41) }));
    const open = await p(b.projectId);
    assert.deepEqual([open.pausedAt, open.ball, open.waitingSince], [null, "us", null]);
    assert.ok((await db.select().from(activity).where(eq(activity.projectId, b.projectId))).some((x) => x.text === "Priya answered, so it's open again"));
    assert.deepEqual(await days(41, 95, b), []);

    // something sent counts too, though the rest is still theirs: the days start again
    await db.update(project).set({ ball: "us", waitingSince: null });
    const c = await waiting();
    await days(1, 31, c);
    await h.run(sendNeed({ ...c, needId: "photos", note: "In the folder", now: onDay(32) }));
    assert.deepEqual([(await p(c.projectId)).pausedAt, (await p(c.projectId)).ball], [null, "client"]);
    assert.deepEqual((await days(32, 62, c)).map((x) => x.split(" ")[0]), ["55", "62"], "23 and 30 days later");
    // Aryan's own pause is a decision: Priya can't undo it, and nothing more happens
    await edit(c.projectId, { kind: "reopen" }, onDay(63));
    await edit(c.projectId, { kind: "pause" }, onDay(64));
    assert.equal(await failure(approvePhase({ ...c, phaseId: "discovery", now: onDay(65) })), "EditRefused");
    assert.equal((await h.run(loadPortalProject(c.projectId, { kind: "client", email: c.email }, onDay(65))))?.quietIso, null);
    assert.deepEqual(await days(64, 200, c), []);
  });

  test("a proposal that was sent and a price that was asked count, and answering either after the pause opens it again", async () => {
    await turn("chase", true, onDay(-1));
    const email = `dev${++seq}@north.test`;
    const { projectId } = await h.run(addRequest({ request: { name: "Dev Malhotra", company: `North ${seq}`, email, details: "A dashboard", source: "Call", referrer: "" }, by: aryan, now: onDay(0, "09:00:00") }));
    await h.run(startDraft({ projectId, by: aryan, now: onDay(0, "09:00:00") }));
    const r = await h.run(loadProposal(projectId));
    if (!r?.draft) throw new Error("no draft");
    const { draftRev } = await h.run(saveDraft({ projectId, draftRev: r.draftRev, content: { ...lumen(r.draft), validUntilIso: addDays(D0, 60) }, by: aryan, now: onDay(0) }));
    await h.run(sendProposal({ projectId, draftRev, note: "Here it is.", by: aryan, now: onDay(0) }));
    await tick(onDay(0, "12:01:00"), { email });
    const [warned] = await tick(onDay(23), { email });
    assert.match(warned?.text ?? "", /Proposal N\w*-\d+, version 1, ₹4,70,000/);
    await days(24, 31, { email });
    assert.ok((await p(projectId)).pausedAt);
    const seen = await h.run(loadPortalProject(projectId, { kind: "client", email }, onDay(32)));
    assert.equal(seen?.proposal?.canAccept, true);
    await h.run(askAbout({ projectId, email, kind: "question", anchor: null, body: "Can we start in January?", now: onDay(32) }));
    assert.deepEqual([(await p(projectId)).pausedAt, (await p(projectId)).ball], [null, "us"]);

    const who = await signed();
    const line = (await readSignedLines(db, [who.projectId])).get(who.projectId)?.[0];
    assert.ok(line);
    const { id } = await h.run(saveChange({ projectId: who.projectId, of: null, messageId: null, fields: { title: "WhatsApp reminders", body: "A message the day before.", lineId: line.id, pricePaise: 38_000_00, days: 0 }, send: true, by: aryan, now: onDay(0) }));
    await days(0, 22, who);
    assert.match((await days(23, 23, who)).join(), /^23 Two things are waiting on you/, "the price, and the photos");
    await days(24, 30, who);
    await h.run(answerChange({ projectId: who.projectId, email: who.email, id, accept: true, toIso: null, now: onDay(33) }));
    assert.equal((await p(who.projectId)).pausedAt, null);
  });

  test("a week without a tick: one step at a time, and never sooner than the email before it said", async () => {
    await turn("chase", true, onDay(-1));
    const who = await waiting();
    assert.deepEqual(await days(1, 22, who), []);
    // nothing runs from day 23 to 31
    const [late] = await tick(onDay(32), who);
    assert.equal(late?.subject, "Two things are waiting on you before 14 Nov");
    assert.equal(addDays(D0, 39), "2026-11-14");
    assert.deepEqual(await days(32, 45, who), ["39 Booking site is paused"]);
    // nor from 76 to 95: the close warning, then a fortnight
    assert.deepEqual((await days(96, 115, who)).map((x) => x.split(" ")[0]), ["96", "109", "110"]);
    assert.ok((await p(who.projectId)).closedAt);
  });

  test("a warning that didn't go blocks the pause until it has, and the client then has the full week", async () => {
    await turn("chase", true, onDay(-1));
    const who = await waiting();
    await days(1, 22, who);
    h.answers.push(422);
    assert.deepEqual(await days(23, 40, who), []);
    assert.equal((await p(who.projectId)).pausedAt, null);
    assert.deepEqual((await row(who.projectId, onDay(40))).flag, { tone: "bad", label: "Warning didn't send" });
    assert.equal(await failure(resendWarning({ projectId: who.projectId, by: aryan, now: onDay(41) })), "ok");
    assert.match((await tick(onDay(41, "12:01:00"), who))[0]?.subject ?? "", /before 23 Nov/);
    assert.equal(addDays(D0, 48), "2026-11-23");
    assert.deepEqual(await days(42, 60, who), ["48 Booking site is paused"]);
  });

  test("a retry at night waits for nine in the morning, and isn't counted as a try", async () => {
    await turn("chase", true, onDay(-1));
    const who = await waiting();
    h.answers.push(503);
    assert.deepEqual(await tick(onDay(23, "19:59:30"), who), []);
    assert.deepEqual(await tick(onDay(23, "20:05:00"), who), []);
    const [job] = await db.select().from(outbox).where(eq(outbox.kind, "chase"));
    assert.deepEqual([job?.attempts, job?.runAfter.getTime()], [1, onDay(24, "09:00:00").getTime()]);
    assert.equal((await tick(onDay(24, "09:00:00"), who)).length, 1);
  });

  test("switching it on sends nothing that was due before, and counts again from that day", async () => {
    const old = await waiting();
    const fresh = await waiting();
    await db.update(project).set({ waitingSince: onDay(20) }).where(eq(project.id, fresh.projectId));
    await turn("chase", true, onDay(40));
    assert.deepEqual(await days(40, 62, old), []);
    assert.deepEqual((await days(63, 70, old)).map((x) => x.split(" ")[0]), ["63", "70"], "23 and 30 days after it was switched on");
    // day 23 of the other one was still to come
    const [key] = await db.select().from(outbox).where(like(outbox.key, `chase:${fresh.projectId}:%:23`));
    assert.equal(key?.doneAt?.getTime(), onDay(43).getTime());
    // off again: it stays paused, and nothing follows
    await turn("chase", false, onDay(71));
    assert.deepEqual(await days(71, 200, old), []);
    assert.equal((await p(old.projectId)).closedAt, null);
  });

  test("a hold stops the clock and taking it off goes on from there; spam and closed projects don't count", async () => {
    await turn("chase", true, onDay(-1));
    const who = await waiting();
    await edit(who.projectId, { kind: "hold" }, onDay(20));
    assert.deepEqual(await days(20, 49, who), []);
    const held = await row(who.projectId, onDay(49));
    assert.deepEqual([held.held, held.wait?.days, held.wait?.next], [true, 20, null]);
    await edit(who.projectId, { kind: "release" }, onDay(50));
    assert.deepEqual((await days(50, 62, who)).map((x) => x.split(" ")[0]), ["53", "60"]);
    const other = await waiting();
    await edit(other.projectId, { kind: "close" }, onDay(3));
    const junk = await waiting();
    await db.insert(request).values({ name: "x", email: junk.email, company: "x", details: "x", origin: "", country: "", spamAt: onDay(1), projectId: junk.projectId });
    assert.deepEqual([...(await days(3, 60, other)), ...(await days(3, 95, junk))], []);
  });

  // what happens on which days, whatever was done to it and when chasing was switched on
  const holdFrom = (a: number, b: number) => ({ [a]: { kind: "hold" }, [b]: { kind: "release" } }) satisfies Record<number, ProjectChange>;
  const walks: { name: string; on: number; since?: number; edits?: Record<number, ProjectChange>; off?: [number, number]; went: number[] }[] = [
    { name: "switched on late", on: 40, went: [63, 70, 116, 129, 130] },
    { name: "switched on late, then off and on again after the pause", on: 40, off: [71, 75], went: [63, 70, 116, 129, 130] },
    { name: "a hold before the warning", on: -1, edits: holdFrom(20, 50), went: [53, 60, 106, 119, 120] },
    { name: "a hold between the warning and the pause: the date it gave has gone, so it is said again", on: -1, edits: holdFrom(25, 35), went: [23, 35, 42, 86, 99, 100] },
    { name: "a hold after the pause", on: -1, edits: holdFrom(60, 80), went: [23, 30, 96, 109, 110] },
    { name: "switched on late, with a hold before the warning", on: 40, edits: holdFrom(60, 90), went: [93, 100, 146, 159, 160] },
    { name: "switched on late, with a hold after the pause", on: 40, edits: holdFrom(80, 90), went: [63, 70, 126, 139, 140] },
    { name: "switched on late, with two holds", on: 40, edits: { ...holdFrom(45, 55), ...holdFrom(60, 80) }, went: [93, 100, 146, 159, 160] },
    { name: "switched on late, in the middle of a hold", on: 40, edits: holdFrom(30, 50), went: [73, 80, 126, 139, 140] },
    { name: "switched on in the middle of a hold, before anything was due", on: 40, since: 25, edits: holdFrom(30, 50), went: [68, 75, 121, 134, 135] },
  ];
  for (const w of walks)
    test(`day by day to the close: ${w.name}`, async () => {
      const who = await waiting();
      if (w.since !== undefined) await db.update(project).set({ waitingSince: onDay(w.since) }).where(eq(project.id, who.projectId));
      const went: number[] = [];
      for (let n = w.on < 0 ? w.on : 0; n <= 170; n++) {
        const change = w.edits?.[n];
        if (change) await edit(who.projectId, change, onDay(n));
        if (n === w.on || n === w.off?.[1]) await turn("chase", true, onDay(n));
        if (n === w.off?.[0]) await turn("chase", false, onDay(n));
        went.push(...(await tick(onDay(n), who)).map(() => n));
      }
      assert.deepEqual(went, w.went);
      assert.equal((await p(who.projectId)).closedAt?.getTime(), onDay(w.went.at(-1) ?? 0).getTime());
    });

  test("taking a reply back puts the client's clock back where it was", async () => {
    await turn("chase", true, onDay(-1));
    const who = await waiting();
    assert.equal((await days(1, 25, who)).length, 1);
    const reply = async (now: Date) => (await h.run(replyToClient({ projectId: who.projectId, body: "Any news?", after: null, by: aryan, now }))).messageId;
    const messageId = await reply(onDay(26));
    assert.equal((await p(who.projectId)).waitingSince?.getTime(), onDay(26).getTime());
    await h.run(undoReply({ messageId, by: aryan, now: onDay(26, "12:00:03") }));
    assert.equal((await p(who.projectId)).waitingSince?.getTime(), onDay(0).getTime());
    assert.deepEqual((await days(26, 31, who)).map((x) => x.split(" ")[0]), ["30"], "no second warning, and the pause on its day");
  });

  test("two replies taken back, the first one first, put the clock back too", async () => {
    const who = await waiting();
    const reply = async (by: Editor, after: number | null, now: Date) => (await h.run(replyToClient({ projectId: who.projectId, body: "Any news?", after, by, now }))).messageId;
    const first = await reply(aryan, null, onDay(26));
    const second = await reply(mayank, first, onDay(26, "12:00:04"));
    await h.run(undoReply({ messageId: first, by: aryan, now: onDay(26, "12:00:06") }));
    assert.equal((await p(who.projectId)).waitingSince?.getTime(), onDay(26, "12:00:04").getTime(), "Mayank's still stands");
    await h.run(undoReply({ messageId: second, by: mayank, now: onDay(26, "12:00:08") }));
    assert.deepEqual([(await p(who.projectId)).ball, (await p(who.projectId)).waitingSince?.getTime()], ["client", onDay(0).getTime()]);
  });

  test("a project the old code handed to its client during a deploy gets its clock from the next tick, with chasing off too", async () => {
    const who = await waiting();
    await db.update(project).set({ waitingSince: null }).where(eq(project.id, who.projectId));
    await tick(onDay(3, "23:00:00"), who);
    assert.equal((await p(who.projectId)).waitingSince?.getTime(), onDay(3, "23:00:00").getTime());
    await tick(onDay(4), who);
    assert.equal((await p(who.projectId)).waitingSince?.getTime(), onDay(3, "23:00:00").getTime(), "once");
    assert.equal(await failure(nudgeClient({ projectId: who.projectId, by: aryan, now: onDay(5) })), "ok");
  });

  test("a nudge goes now with chasing off, once a day, and can be taken back", async () => {
    const who = await waiting();
    const nudge = (by: Editor, now: Date) => failure(nudgeClient({ projectId: who.projectId, by, now }));
    assert.equal(await nudge(mayank, onDay(5, "22:00:00")), "ok");
    assert.equal(await nudge(aryan, onDay(5, "22:00:02")), "EditRefused");
    assert.equal(await failure(undoNudge({ projectId: who.projectId, by: aryan, now: onDay(5, "22:00:03") })), "EditRefused", "it's Mayank's");
    await h.run(undoNudge({ projectId: who.projectId, by: mayank, now: onDay(5, "22:00:04") }));
    assert.deepEqual(await tick(onDay(5, "22:01:00"), who), []);
    assert.equal(await nudge(mayank, onDay(5, "22:02:00")), "ok");
    const [sent] = await tick(onDay(5, "22:03:00"), who);
    assert.deepEqual([sent?.subject, sent?.from.split(" ")[0]], ["Two things are waiting on you", "Mayank"], "at night too: someone pressed it");
    assert.doesNotMatch(sent?.text ?? "", /pause/i);
    assert.equal(await failure(undoNudge({ projectId: who.projectId, by: mayank, now: onDay(5, "22:03:01") })), "EditRefused");
    assert.equal((await row(who.projectId, onDay(5))).wait?.nudged, true);
    assert.equal(await nudge(aryan, onDay(6)), "ok");
    await h.run(approvePhase({ ...who, phaseId: "discovery", now: onDay(6, "12:00:05") }));
    assert.deepEqual(await tick(onDay(6, "12:01:00"), who), [], "she answered first");
    assert.equal(await nudge(aryan, onDay(7)), "EditRefused", "it's our move");
  });

  test("unpaid invoices: the day before, then 3, 10 and 20 days after, until there is nothing to pay", async () => {
    const issue = async () => {
      const who = await signed();
      const now = ist("2026-11-02");
      const books = async () => {
        const b = await h.run(loadProjectInvoices(who.projectId, now));
        if (!b) throw new Error("no books");
        return b;
      };
      if ((await books()).business.rev === 0) await h.run(saveBusiness({ rev: 0, details: { ...noBusiness, legalName: "Name Surname", address: "12 Example Road, Pune 411000", accountName: "NAME SURNAME", bank: "Example Bank", account: "000000000000", ifsc: "EXMP0000000", upi: "name@examplebank", dueDays: 7 }, nextSeq: 1, by: aryan, now }));
      await h.run(saveBilling({ projectId: who.projectId, rev: (await books()).billing.rev, details: { ...noBilling, name: "Lumen Clinics Pvt. Ltd.", address: "14 Example Road, Bengaluru", email: `accounts${seq}@lumen.test`, tdsPct: 2 }, by: aryan, now }));
      const b = await books();
      const id = b.invoices[0]?.id ?? 0;
      await h.run(issueInvoice({ invoiceId: id, seen: { rev: b.invoices[0]?.rev ?? 0, businessRev: b.business.rev, billingRev: b.billing.rev, number: b.next.invoice }, by: aryan, now }));
      await h.run(drain(handlers, { now: () => ist("2026-11-02", "12:01:00") }));
      return { ...who, id, bills: { email: `accounts${seq}@lumen.test` } };
    };
    const inv = async (x: { projectId: string; id: number }, now: Date) => {
      const i = (await h.run(loadProjectInvoices(x.projectId, now)))?.invoices.find((y) => y.id === x.id);
      if (!i) throw new Error("no invoice");
      return i;
    };
    const a = await issue();
    const due = (await inv(a, ist("2026-11-03"))).dueIso ?? "";
    const from = async (n: number, to: number) => {
      const out: string[] = [];
      for (let d = n; d <= to; d++) for (const m of await tick(ist(addDays(due, d)), a.bills)) out.push(`${d} ${m.subject}`);
      return out;
    };

    // by hand, with it off
    assert.equal(await failure(remindInvoice({ invoiceId: a.id, by: aryan, now: ist(due) })), "EditRefused", "not late yet");
    assert.deepEqual(await from(-3, 5), []);
    await h.run(remindInvoice({ invoiceId: a.id, by: mayank, now: ist(addDays(due, 5)) }));
    await h.run(undoRemind({ invoiceId: a.id, by: mayank, now: ist(addDays(due, 5), "12:00:04") }));
    await h.run(remindInvoice({ invoiceId: a.id, by: aryan, now: ist(addDays(due, 5), "12:00:05") }));
    assert.equal(await failure(remindInvoice({ invoiceId: a.id, by: aryan, now: ist(addDays(due, 5), "12:00:06") })), "EditRefused", "once a day");
    const [byHand] = await tick(ist(addDays(due, 5), "12:01:00"), a.bills);
    assert.match(byHand?.subject ?? "", /^₹[\d,]+ on invoice INV-26-27\/001 was due on /);
    assert.deepEqual([byHand?.cc, byHand?.attachments?.length], [[a.email], 1]);

    // on from day 6: day 3 was before that
    await turn("invoices", true, ist(addDays(due, 6)));
    assert.deepEqual((await from(6, 9)), []);
    assert.equal((await from(10, 14)).length, 1);
    // part of it comes in: the next one asks for the rest
    const left = owed(await inv(a, ist(addDays(due, 15))));
    await h.run(recordPayment({ invoiceId: a.id, paid: { receivedPaise: left - 10_000_00, tdsPaise: 0, receivedOn: addDays(due, 15), method: "NEFT", reference: "X1" }, receipt: false, owedPaise: left, by: aryan, now: ist(addDays(due, 15)) }));
    const [last, ...none] = await from(16, 40);
    assert.match(last ?? "", /^20 ₹10,000 on invoice/);
    assert.equal(none.length, 0);

    // the whole run for one that is never paid, and none once it is credited
    const b = await issue();
    const subjects: string[] = [];
    for (let d = -3; d <= 12; d++) for (const m of await tick(ist(addDays(due, d)), b.bills)) subjects.push(`${d} ${m.subject.split(" ").slice(-2).join(" ")}`);
    assert.deepEqual(subjects.map((s) => s.split(" ")[0]), ["10"], "it was switched on after day 3 of this one too");
    await turn("invoices", false, ist("2026-11-01"));
    await turn("invoices", true, ist("2026-11-01"));
    const c = await issue();
    const run: string[] = [];
    for (let d = -3; d <= 12; d++) for (const m of await tick(ist(addDays(due, d)), c.bills)) run.push(`${d} ${m.subject.split("INV-26-27/")[1]?.slice(4)}`);
    assert.deepEqual(run, ["-1 is due tomorrow", "3 was due on 9 Nov", "10 was due on 9 Nov"]);
    const at = ist(addDays(due, 13));
    const books = await h.run(loadProjectInvoices(c.projectId, at));
    await h.run(creditInvoice({ invoiceId: c.id, amountPaise: owed(await inv(c, at)), reason: "Not going ahead.", seen: { number: books?.next.credit ?? "", owedPaise: owed(await inv(c, at)) }, by: aryan, now: at }));
    await tick(ist(addDays(due, 13), "12:01:00"), c.bills);
    for (let d = 14; d <= 30; d++) assert.deepEqual(await tick(ist(addDays(due, d)), c.bills), []);
  });

  test("monthly costs: lines the client sees after ten seconds, and one email on the 1st at 10:30 once it is live", async () => {
    const who = await signed();
    const { projectId } = who;
    const seen = async (now: Date) => (await h.run(loadPortalProject(projectId, { kind: "client", email: who.email }, now)))?.costs.lines.map((l) => `${l.label} ${l.monthlyPaise / 100}`);
    const save = (of: number | null, fields: { label: string; note: string; monthlyPaise: number } | null, now: Date) => h.run(saveCost({ projectId, of, fields, by: aryan, now }));
    const vercel = await save(null, { label: "Vercel", note: "Hosting", monthlyPaise: 1_700_00 }, ist("2026-11-10"));
    assert.deepEqual(await seen(ist("2026-11-10", "12:00:05")), []);
    assert.deepEqual(await seen(ist("2026-11-10", "12:00:10")), ["Vercel 1700"]);
    const domain = await save(null, { label: "Domain", note: "", monthlyPaise: 300_00 }, ist("2026-11-10", "13:00:00"));
    // changing one ends it and adds another; two people can't both change the same one
    const dearer = await save(vercel.added, { label: "Vercel", note: "Hosting", monthlyPaise: 1_900_00 }, ist("2026-11-11"));
    assert.equal(await failure(saveCost({ projectId, of: vercel.added, fields: null, by: mayank, now: ist("2026-11-11") })), "StaleEdit");
    assert.equal(await failure(undoCost({ projectId, added: dearer.added, ended: dearer.ended, by: mayank, now: ist("2026-11-11", "12:00:03") })), "EditRefused");
    await h.run(undoCost({ projectId, added: dearer.added, ended: dearer.ended, by: aryan, now: ist("2026-11-11", "12:00:04") }));
    assert.deepEqual(await seen(ist("2026-11-11", "13:00:00")), ["Vercel 1700", "Domain 300"]);
    const gone = await save(domain.added, null, ist("2026-11-12"));
    assert.equal(await failure(undoCost({ projectId, added: null, ended: gone.ended, by: aryan, now: new Date(ist("2026-11-12").getTime() + UNDO_MS) })), "EditRefused", "too late");
    assert.equal(await failure(saveCost({ projectId, of: null, fields: { label: "Free", note: "", monthlyPaise: 0 }, by: aryan })), "EditRefused");

    await turn("costs", true, ist("2026-11-12"));
    assert.deepEqual(await tick(ist("2026-12-01", "10:31:00"), who), [], "it isn't live");
    await h.run(setLaunched({ projectId, rev: (await p(projectId)).rev, onIso: "2026-12-16", by: aryan, now: ist("2026-12-02") }));
    assert.deepEqual(await tick(ist("2027-01-01", "10:29:00"), who), []);
    const [sent, ...more] = await tick(ist("2027-01-01", "10:30:00"), who);
    assert.equal(more.length, 0);
    assert.equal(sent?.subject, "Booking site costs ₹1,700 a month to run");
    assert.match(sent?.text ?? "", new RegExp(`Vercel, hosting[\\s\\S]*/c/${projectId}/costs`));
    assert.deepEqual(await tick(ist("2027-01-02", "11:00:00"), who), [], "once a month");
    // switched on after 10:30 on the 1st, February's is not sent
    await turn("costs", false, ist("2027-01-10"));
    await turn("costs", true, ist("2027-02-01", "11:00:00"));
    assert.deepEqual(await tick(ist("2027-02-01", "11:01:00"), who), []);
    assert.equal((await tick(ist("2027-03-01", "10:45:00"), who)).length, 1);
    await save(vercel.added, null, ist("2027-03-05"));
    assert.deepEqual(await tick(ist("2027-04-01", "10:45:00"), who), [], "no lines, no email");
    assert.deepEqual((await h.run(Effect.promise(() => readAutomations(db)))).map((x) => [x.id, x.on]), [["returning", false], ["updates", false], ["chase", false], ["invoices", false], ["costs", true]]);
    assert.equal((await db.select().from(client).where(and(eq(client.contactEmail, who.email)))).length, 1);
  });

  test("a monthly cost ended before the client could see it never reaches their page", async () => {
    const who = await signed();
    const { projectId } = who;
    const seen = async (time: string) => (await h.run(loadPortalProject(projectId, { kind: "client", email: who.email }, ist("2026-11-10", time))))?.costs.lines.map((l) => l.label);
    const save = (of: number | null, label: string | null, time: string) => h.run(saveCost({ projectId, of, fields: label === null ? null : { label, note: "", monthlyPaise: 1_700_00 }, by: aryan, now: ist("2026-11-10", time) }));
    const wrong = await save(null, "Wrong", "12:00:00");
    await save(wrong.added, null, "12:00:05");
    for (const time of ["12:00:08", "12:00:11", "12:00:14", "12:00:16"]) assert.deepEqual(await seen(time), [], time);
    // one they have, changed twice in ten seconds: they keep it until the second change can't be undone
    const { added } = await save(null, "Vercel", "13:00:00");
    const typo = await save(added, "Vercl Pro", "14:00:00");
    await save(typo.added, "Vercel Pro", "14:00:05");
    assert.deepEqual([await seen("14:00:08"), await seen("14:00:12"), await seen("14:00:15")], [["Vercel"], ["Vercel"], ["Vercel Pro"]]);
  });

  test("monthly costs typed just after the 1st wait for next month, and an outage on the 1st still sends what was there", async () => {
    const cost = (projectId: string, label: string, of: number | null, now: Date) => h.run(saveCost({ projectId, of, fields: { label, note: "", monthlyPaise: 1_700_00 }, by: aryan, now }));
    const live = async (projectId: string, now: Date) => h.run(setLaunched({ projectId, rev: (await p(projectId)).rev, onIso: "2026-12-20", by: aryan, now }));
    await turn("costs", true, ist("2026-12-01"));
    const [typed, dated, ready] = [await signed(), await signed(), await signed()];
    // its first line on the 2nd
    await live(typed.projectId, ist("2026-12-21"));
    await cost(typed.projectId, "Vercel", null, ist("2027-01-02", "15:00:00"));
    // its lines in time, and its live date on the 2nd
    await cost(dated.projectId, "Vercel", null, ist("2026-12-21"));
    await live(dated.projectId, ist("2027-01-02", "15:00:20"));
    // all of it in time, and a line changed on the 2nd before the first tick since the outage
    await live(ready.projectId, ist("2026-12-21"));
    const { added } = await cost(ready.projectId, "Vercel", null, ist("2026-12-21"));
    await cost(ready.projectId, "Vercel Pro", added, ist("2027-01-02", "15:00:00"));
    const from = h.sent.length;
    for (const time of ["15:01:00", "15:05:00"]) await tick(ist("2027-01-02", time), ready);
    assert.deepEqual(h.sent.slice(from).map((m) => m.to), [[ready.email]]);
    await tick(ist("2027-02-01", "10:30:00"), ready);
    assert.deepEqual(h.sent.slice(from + 1).map((m) => m.to[0]).sort(), [typed.email, dated.email, ready.email].sort());
  });
});
