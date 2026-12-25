// The work on a real Postgres, from a signed proposal to the last phase approved, as the crew and the client do it
// (lib/work/write.ts), with what each side sees and is emailed on the way. Run: `pnpm test:db` (needs Docker).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { and, eq } from "drizzle-orm";
import { Effect } from "effect";
import { setAutomation } from "@/lib/automations";
import type { Database, Db } from "@/lib/db/db";
import { loadPipeline } from "@/lib/db/pipeline";
import { loadPortalProject } from "@/lib/db/portal";
import { activity, crew, needReceived, outbox, project, workUpdate } from "@/lib/db/schema";
import { loadInbox } from "@/lib/inbox/load";
import { replyToClient } from "@/lib/inbox/write";
import { enqueueDue } from "@/lib/jobs/due";
import type { Mailer } from "@/lib/jobs/mail";
import { drain } from "@/lib/jobs/outbox";
import { handlers } from "@/lib/jobs/tick";
import { istDate } from "@/lib/platform/format";
import { waitingOn } from "@/lib/platform/waiting";
import { editProject, type Editor } from "@/lib/projects/edit";
import type { Content } from "@/lib/proposals/content";
import { loadProposal } from "@/lib/proposals/load";
import { acceptProposal, saveDraft, sendProposal, startDraft } from "@/lib/proposals/write";
import { addRequest } from "@/lib/requests/add";
import { readProjectWork } from "@/lib/work/load";
import { digestBefore } from "@/lib/jobs/work";
import { approvePhase, askApproval, postUpdate, recordApproval, resendWork, sendBack, sendNeed, setNeedReceived, startWork, undoWork, writeToCrew } from "@/lib/work/write";
import { startHarness } from "./harness";

const aryan: Editor = { id: "aryan", name: "Aryan", initials: "AK" };
const mayank: Editor = { id: "mayank", name: "Mayank", initials: "MK" };
/** a moment in India, 2026 */
const ist = (day: string, time = "12:00:00") => new Date(`2026-${day}T${time}+05:30`);

const lumen = (from: Content): Content => ({
  ...from,
  title: "Booking site and patient app",
  intro: "Half the calls to your front desk are people asking for a slot.",
  phases: [
    { id: "discovery", name: "Discovery", startIso: "2026-10-06", endIso: "2026-10-24", note: "", lines: [{ id: "a", title: "Clinic visits", note: "", pricePaise: 90_000_00 }] },
    { id: "build", name: "Build", startIso: "2026-10-28", endIso: "2026-11-29", note: "", lines: [{ id: "b", title: "Booking site", note: "", pricePaise: 3_80_000_00 }] },
  ],
  needs: [
    { id: "photos", label: "Clinic photos", dateIso: "2026-10-12" },
    { id: "sms", label: "SMS sender ID", dateIso: "2026-11-25" },
  ],
  validUntilIso: "2026-10-10",
});

describe("the work on Postgres", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let db: Database;
  let seq = 0;

  const p = async (id: string) => {
    const [row] = await db.select().from(project).where(eq(project.id, id));
    if (!row) throw new Error(`no project ${id}`);
    return row;
  };
  const rev = async (id: string) => (await p(id)).rev;
  const row = async (id: string, now: Date) => {
    const r = (await h.run(loadPipeline(istDate(now)))).rows.find((x) => x.id === id);
    if (!r) throw new Error(`no row ${id}`);
    return r;
  };
  const item = async (id: string, now: Date) => (await h.run(loadInbox(now))).items.find((i) => i.id === id && !i.answered);
  const thread = async (id: string, now: Date) => (await h.run(loadInbox(now))).threads.find((t) => t.id === id);
  const seen = async (who: { projectId: string; email: string }, now: Date) => h.run(loadPortalProject(who.projectId, { kind: "client", email: who.email }, now));
  /** what is waiting, by title: ours, then theirs */
  const cards = async (id: string, now: Date) => {
    const { onUs, onClient } = waitingOn(await row(id, now), await item(id, now), [], istDate(now), true, await readProjectWork(db, id));
    return [onUs.map((c) => c.title), onClient.map((c) => c.title)];
  };
  const drainAt = (now: Date) => h.run(drain(handlers, { now: () => now }));
  const failure = <A, E extends { _tag: string }>(e: Effect.Effect<A, E, Db | Mailer>) => h.run(e.pipe(Effect.as("ok"), Effect.catch((x: E) => Effect.succeed(x._tag))));

  /** Priya's project, signed on 2 October */
  const signed = async () => {
    const email = `priya${++seq}@lumen.test`;
    const now = ist("10-01");
    const { projectId } = await h.run(addRequest({ request: { name: "Dr. Priya Shetty", company: `Lumen Clinics ${seq}`, email, details: "Patients book by phone", source: "Call", referrer: "" }, by: aryan, now }));
    await h.run(startDraft({ projectId, by: aryan, now }));
    const r = await h.run(loadProposal(projectId));
    if (!r?.draft) throw new Error("no draft");
    const { draftRev } = await h.run(saveDraft({ projectId, draftRev: r.draftRev, content: lumen(r.draft), by: aryan, now }));
    await h.run(sendProposal({ projectId, draftRev, note: "Here it is.", by: aryan, now }));
    await h.run(acceptProposal({ projectId, email, version: 1, plan: "fixed", signerName: "Dr. Priya Shetty", company: "Lumen Clinics Pvt. Ltd.", poNumber: "", signature: "M10 20 L30 40 L50 20", now: ist("10-02") }));
    await drainAt(ist("10-02", "12:01:00"));
    return { projectId, email };
  };
  const started = async () => {
    const who = await signed();
    await h.run(startWork({ projectId: who.projectId, rev: await rev(who.projectId), by: aryan, now: ist("10-06") }));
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

  test("from signed to every phase approved, with both sides in step", async () => {
    const who = await signed();
    const { projectId: id } = who;
    assert.equal((await row(id, ist("10-03"))).step, "accepted");
    assert.deepEqual(await cards(id, ist("10-03")), [["First phase"], ["Clinic photos"]]);

    // Aryan starts it, takes it back, and starts it again
    const first = await h.run(startWork({ projectId: id, rev: await rev(id), by: aryan, now: ist("10-06") }));
    assert.equal((await row(id, ist("10-06"))).step, "active");
    assert.equal((await seen(who, ist("10-06", "12:00:05")))?.step, "accepted", "Priya doesn't see what can be taken back");
    await h.run(undoWork({ projectId: id, rev: first.rev, by: aryan, now: ist("10-06", "12:00:05") }));
    assert.deepEqual([(await row(id, ist("10-06"))).step, (await p(id)).dueOn], ["accepted", "2026-10-06"]);
    const again = await h.run(startWork({ projectId: id, rev: await rev(id), by: aryan, now: ist("10-06", "12:01:00") }));
    assert.equal(await failure(undoWork({ projectId: id, rev: again.rev, by: aryan, now: ist("10-06", "12:01:10") })), "EditRefused", "ten seconds later she can see it");
    const r = await row(id, ist("10-06", "13:00:00"));
    assert.deepEqual([r.step, r.phase, r.dueIso, r.ball], ["active", "Phase 1 of 2, Discovery", "2026-10-24", "us"]);
    const hers = await seen(who, ist("10-06", "13:00:00"));
    assert.deepEqual([hers?.step, hers?.work?.phases.map((x) => x.state)], ["active", ["now", "next"]]);

    // she sends the photos; Mayank can't find them, she says so again, and they arrive
    await h.run(sendNeed({ ...who, needId: "photos", note: "https://drive.test/photos", now: ist("10-07") }));
    assert.equal((await item(id, ist("10-07", "13:00:00")))?.line, "Priya says Clinic photos is sent");
    assert.deepEqual(await cards(id, ist("10-07", "13:00:00")), [["Clinic photos", "Discovery"], []]);
    await h.run(setNeedReceived({ projectId: id, rev: await rev(id), needId: "photos", received: false, by: mayank, now: ist("10-07", "14:00:00") }));
    await drainAt(ist("10-07", "14:00:11"));
    assert.equal(h.sent.at(-1)?.subject, "We don't have this yet: Clinic photos");
    assert.equal(await item(id, ist("10-07", "15:00:00")), undefined, "the crew has dealt with it");
    await h.run(sendNeed({ ...who, needId: "photos", note: "In the shared folder", now: ist("10-08") }));
    await h.run(setNeedReceived({ projectId: id, rev: await rev(id), needId: "photos", received: true, by: mayank, now: ist("10-08", "13:00:00") }));
    const [got] = await db.select().from(needReceived).where(eq(needReceived.projectId, id));
    assert.deepEqual([got?.crewId, got?.note], ["mayank", "In the shared folder"]);

    // it slips: Priya is emailed at once and the date moves for both
    const late = { projectId: id, phaseId: "discovery", health: "atrisk" as const, body: "The second clinic visit moved. Discovery ends three days later." };
    assert.equal(await failure(postUpdate({ ...late, rev: await rev(id), movedTo: null, by: mayank, now: ist("10-20") })), "EditRefused", "At risk needs a date");
    await h.run(postUpdate({ ...late, rev: await rev(id), movedTo: "2026-10-27", by: mayank, now: ist("10-20") }));
    const early = await seen(who, ist("10-20", "12:00:09"));
    assert.deepEqual([early?.work?.updates.length, early?.work?.phases[0]?.endIso], [0, "2026-10-24"]);
    assert.equal((await drainAt(ist("10-20", "12:00:09"))).done, 0);
    await drainAt(ist("10-20", "12:00:11"));
    const mail = h.sent.at(-1);
    assert.deepEqual([mail?.to, mail?.subject, mail?.reply_to], [[who.email], "Discovery is at risk, now ends 27 Oct", "mayank@blank.test"]);
    assert.match(mail?.text ?? "", new RegExp(`/c/${id}`));
    const told = await seen(who, ist("10-20", "12:01:00"));
    assert.deepEqual([told?.work?.updates[0]?.mailed, told?.work?.phases[0]?.endIso], ["sent", "2026-10-27"]);
    assert.deepEqual([(await row(id, ist("10-21"))).health, (await p(id)).dueOn], ["atrisk", "2026-10-27"]);

    // she writes about it; Mayank answers in the Inbox, and the email is about the work, not a proposal
    await h.run(writeToCrew({ ...who, anchor: "Discovery", body: "Is the launch still in November?", now: ist("10-21") }));
    assert.equal((await item(id, ist("10-21", "13:00:00")))?.asks, true);
    await h.run(replyToClient({ projectId: id, body: "Yes, 29 November holds.", after: null, by: mayank, now: ist("10-21", "13:00:00") }));
    assert.deepEqual([(await p(id)).ball, (await p(id)).waitingSince], ["us", null], "she owes us nothing now");
    await drainAt(ist("10-21", "13:00:11"));
    const answer = h.sent.at(-1);
    assert.equal(answer?.subject, "Your message about Discovery");
    assert.match(answer?.text ?? "", new RegExp(`/c/${id}/messages`));
    assert.doesNotMatch(answer?.text ?? "", /proposal/i);
    assert.deepEqual((await seen(who, ist("10-22")))?.said.map((m) => m.from), ["client", "crew"]);

    // we ask for approval; something isn't right; we ask again and she approves
    await h.run(askApproval({ projectId: id, rev: await rev(id), phaseId: "discovery", by: aryan, now: ist("10-26") }));
    assert.equal((await p(id)).ball, "client");
    assert.equal(await failure(approvePhase({ ...who, phaseId: "discovery", now: ist("10-26", "12:00:05") })), "EditRefused", "not while Aryan can take it back");
    await drainAt(ist("10-26", "12:00:11"));
    assert.equal(h.sent.at(-1)?.subject, "Discovery is ready for you to approve");
    assert.doesNotMatch(h.sent.at(-1)?.text ?? "", /₹/);
    assert.deepEqual(await cards(id, ist("10-26", "13:00:00")), [[], ["Priya's approval of Discovery"]]);
    await h.run(sendBack({ ...who, phaseId: "discovery", body: "The HSR clinic is missing.", now: ist("10-26", "14:00:00") }));
    assert.deepEqual([(await p(id)).ball, (await item(id, ist("10-26", "15:00:00")))?.line], ["us", "The HSR clinic is missing."]);
    assert.equal((await seen(who, ist("10-26", "15:00:00")))?.said.at(-1)?.anchor, "Discovery, not approved");
    await h.run(replyToClient({ projectId: id, body: "Added.", after: (await h.run(loadInbox(ist("10-26", "15:00:00")))).items.find((i) => i.id === id)?.stored?.lastMessageId ?? null, by: aryan, now: ist("10-26", "16:00:00") }));
    await h.run(askApproval({ projectId: id, rev: await rev(id), phaseId: "discovery", by: aryan, now: ist("10-27") }));
    await h.run(approvePhase({ ...who, phaseId: "discovery", now: ist("10-27", "14:00:00") }));
    assert.equal(await failure(approvePhase({ ...who, phaseId: "discovery", now: ist("10-27", "14:00:01") })), "EditRefused", "once");
    const next = await row(id, ist("10-27", "14:01:00"));
    assert.deepEqual([next.phase, next.ball, next.health, next.dueIso], ["Phase 2 of 2, Build", "us", undefined, "2026-11-29"]);
    const news = await item(id, ist("10-27", "14:01:00"));
    assert.deepEqual([news?.kind, news?.line], ["event", "Priya approved Discovery"]);
    assert.ok((await thread(id, ist("10-27", "14:01:00")))?.entries.some((e) => e.kind === "update"));
    assert.deepEqual((await seen(who, ist("10-27", "14:00:01")))?.work?.phases.map((x) => x.state), ["done", "now"], "her own approval shows at once");

    // the last one she approves on the phone
    const phone = await h.run(recordApproval({ projectId: id, rev: await rev(id), phaseId: "build", by: aryan, now: ist("11-28") }));
    assert.equal((await seen(who, ist("11-28", "12:00:05")))?.work?.phases[1]?.state, "now");
    await h.run(undoWork({ projectId: id, rev: phone.rev, by: aryan, now: ist("11-28", "12:00:06") }));
    assert.equal((await row(id, ist("11-28"))).phase, "Phase 2 of 2, Build");
    await h.run(recordApproval({ projectId: id, rev: await rev(id), phaseId: "build", by: aryan, now: ist("11-28", "13:00:00") }));
    const done = await seen(who, ist("11-28", "14:00:00"));
    assert.deepEqual(done?.work?.phases.map((x) => [x.state, x.approved?.crew]), [["done", null], ["done", "Aryan"]]);
    assert.deepEqual([(await row(id, ist("12-20"))).step, (await row(id, ist("12-20"))).flag], ["active", undefined], "nothing is late once it is all approved");
  });

  test("undo takes back an update with its date and its email, and only for whoever posted it, while nobody has changed anything", async () => {
    const { projectId: id } = await started();
    const post = async (now: Date) => h.run(postUpdate({ projectId: id, rev: await rev(id), phaseId: "discovery", health: "late", body: "Two days behind.", movedTo: "2026-10-26", by: aryan, now }));
    const before = await db.select().from(activity).where(eq(activity.projectId, id));
    const a = await post(ist("10-10"));
    assert.equal(await failure(undoWork({ projectId: id, rev: a.rev, by: mayank, now: ist("10-10", "12:00:03") })), "EditRefused");
    await h.run(undoWork({ projectId: id, rev: a.rev, by: aryan, now: ist("10-10", "12:00:04") }));
    const work = await readProjectWork(db, id);
    assert.deepEqual([work?.updates.length, work?.phases[0]?.endIso, (await p(id)).dueOn], [0, "2026-10-24", "2026-10-24"]);
    assert.equal((await db.select().from(activity).where(eq(activity.projectId, id))).length, before.length);
    assert.equal((await db.select().from(outbox).where(eq(outbox.key, `update:${a.updateId}`))).length, 0);

    const b = await post(ist("10-10", "13:00:00"));
    await h.run(editProject({ projectId: id, rev: b.rev, change: { kind: "owner", ownerId: "mayank" }, by: mayank, now: ist("10-10", "13:00:02") }));
    assert.equal(await failure(undoWork({ projectId: id, rev: b.rev, by: aryan, now: ist("10-10", "13:00:03") })), "StaleEdit");
  });

  test("what we say arrived, or didn't, isn't on her page while it can be taken back", async () => {
    const who = await started();
    const { projectId: id } = who;
    const mark = async (received: boolean, now: Date) => h.run(setNeedReceived({ projectId: id, rev: await rev(id), needId: "photos", received, by: aryan, now }));
    const state = async (now: Date) => (await seen(who, now))?.work?.needs[0]?.state;
    const got = await mark(true, ist("10-07"));
    assert.equal(await state(ist("10-07", "12:00:02")), "open");
    await h.run(undoWork({ projectId: id, rev: got.rev, by: aryan, now: ist("10-07", "12:00:03") }));
    await h.run(sendNeed({ ...who, needId: "photos", note: "In the drive", now: ist("10-07", "12:00:04") }));
    assert.equal(await state(ist("10-07", "12:00:05")), "sent", "what she says shows at once");

    // not received, by mistake: she can't answer what she can't see, so Undo still works
    const not = await mark(false, ist("10-08"));
    assert.equal(await state(ist("10-08", "12:00:02")), "sent");
    await h.run(sendNeed({ ...who, needId: "photos", note: "Again", now: ist("10-08", "12:00:03") }));
    await h.run(undoWork({ projectId: id, rev: not.rev, by: aryan, now: ist("10-08", "12:00:05") }));
    assert.equal(await state(ist("10-08", "12:00:06")), "sent");
    await mark(false, ist("10-09"));
    assert.equal(await state(ist("10-09", "12:00:11")), "open");

    // she says it is sent just after Aryan marked it: both are kept
    await mark(true, ist("10-10"));
    await h.run(sendNeed({ ...who, needId: "photos", note: "On its way", now: ist("10-10", "12:00:03") }));
    const [row] = await db.select().from(needReceived).where(eq(needReceived.projectId, id));
    assert.deepEqual([row?.crewId, row?.note, await state(ist("10-10", "12:00:04"))], ["aryan", "On its way", "received"]);
  });

  test("something that isn't right wins over an approval recorded seconds before", async () => {
    const who = await started();
    const { projectId: id } = who;
    await h.run(askApproval({ projectId: id, rev: await rev(id), phaseId: "discovery", by: aryan, now: ist("10-20") }));
    await h.run(recordApproval({ projectId: id, rev: await rev(id), phaseId: "discovery", by: aryan, now: ist("10-21") }));
    await h.run(sendBack({ ...who, phaseId: "discovery", body: "The HSR clinic is missing.", now: ist("10-21", "12:00:04") }));
    const hers = (await seen(who, ist("10-21", "12:01:00")))?.work?.phases;
    assert.deepEqual(hers?.map((x) => [x.state, x.approved, x.askedAtIso]), [["now", null, null], ["next", null, null]]);
    assert.deepEqual([(await p(id)).dueOn, (await p(id)).ball], ["2026-10-24", "us"]);
    await h.run(askApproval({ projectId: id, rev: await rev(id), phaseId: "discovery", by: aryan, now: ist("10-22") }));
  });

  test("only the project's own client, on an open, shared, started project, and only about what was asked", async () => {
    const who = await signed();
    const other = await started();
    const { projectId: id } = who;
    const refused = async (what: string, e: Effect.Effect<unknown, { _tag: string }, Db | Mailer>) => assert.equal(await failure(e), "EditRefused", what);
    await refused("work hasn't started", writeToCrew({ ...who, anchor: null, body: "Hello", now: ist("10-05") }));
    await h.run(startWork({ projectId: id, rev: await rev(id), by: aryan, now: ist("10-06") }));
    assert.equal(await failure(startWork({ projectId: id, rev: (await rev(id)) - 1, by: aryan, now: ist("10-06") })), "StaleEdit");
    await refused("already started", startWork({ projectId: id, rev: await rev(id), by: aryan, now: ist("10-06") }));
    await refused("another client", writeToCrew({ projectId: id, email: other.email, anchor: null, body: "Hello", now: ist("10-07") }));
    await refused("another client's need", sendNeed({ projectId: id, email: other.email, needId: "photos", note: "", now: ist("10-07") }));
    await refused("nobody asked", approvePhase({ ...who, phaseId: "discovery", now: ist("10-07") }));
    await refused("a phase that isn't on", askApproval({ projectId: id, rev: await rev(id), phaseId: "build", by: aryan, now: ist("10-07") }));
    await refused("too long", postUpdate({ projectId: id, rev: await rev(id), phaseId: "discovery", health: "ontrack", body: "x".repeat(281), movedTo: null, by: aryan, now: ist("10-07") }));
    await h.run(editProject({ projectId: id, rev: await rev(id), change: { kind: "pause" }, by: aryan, now: ist("10-08") }));
    await refused("paused", writeToCrew({ ...who, anchor: null, body: "Hello", now: ist("10-08") }));
    await refused("paused for us too", postUpdate({ projectId: id, rev: await rev(id), phaseId: "discovery", health: "ontrack", body: "Hi", movedTo: null, by: aryan, now: ist("10-08") }));
    assert.equal((await row(id, ist("10-09"))).step, "paused");
  });

  test("an update nobody follows for 14 days goes stale, and an email that fails can go again", async () => {
    const { projectId: id } = await started();
    assert.equal((await row(id, ist("10-19"))).flag, undefined);
    assert.equal((await row(id, ist("10-20"))).flag?.label, "No update in 14 days");
    await h.run(postUpdate({ projectId: id, rev: await rev(id), phaseId: "discovery", health: "late", body: "A week behind.", movedTo: "2026-10-31", by: aryan, now: ist("10-20") }));
    // the other projects' emails first, so this one gets the refusal
    await drainAt(ist("10-20", "12:00:09"));
    h.answers.push(422);
    await drainAt(ist("10-20", "12:00:11"));
    assert.ok((await cards(id, ist("10-20", "13:00:00")))[0]?.includes("Email about Discovery"));
    const updateId = (await readProjectWork(db, id))?.updates[0]?.id ?? 0;
    await h.run(resendWork({ projectId: id, what: { updateId }, by: aryan, now: ist("10-20", "13:00:00") }));
    assert.equal((await drainAt(ist("10-20", "13:00:01"))).done, 1);
    assert.deepEqual([(await row(id, ist("11-02"))).health, (await row(id, ist("11-03"))).health], ["late", undefined]);
  });

  test("On track updates go together on Tuesday and Friday at 10:30, once, and only while an admin has it on", async () => {
    const who = await started();
    const { projectId: id } = who;
    const post = async (body: string, now: Date, health: "ontrack" | "atrisk" = "ontrack") =>
      h.run(postUpdate({ projectId: id, rev: await rev(id), phaseId: "discovery", health, body, movedTo: health === "atrisk" ? "2026-10-30" : null, by: aryan, now }));
    /** the digests sent to Priya by a tick at `now` */
    const digests = async (now: Date) => {
      const from = h.sent.length;
      await h.run(enqueueDue(now));
      await drainAt(now);
      return h.sent.slice(from).filter((m) => m.to.includes(who.email));
    };
    await post("From before it was on.", ist("10-07"));
    // Friday 9 October, with it off
    assert.equal((await digests(ist("10-09", "10:31:00"))).length, 0);
    // on from Saturday: Wednesday's update was due on Friday, so it stays unsent
    await h.run(setAutomation({ id: "updates", on: true, by: aryan, now: ist("10-10") }));
    await post("Both clinics are mapped.", ist("10-11"));
    await post("The wireframes are up.", ist("10-12"));
    await post("Photos are late.", ist("10-12", "13:00:00"), "atrisk");
    assert.equal((await digests(ist("10-12", "18:00:00"))).length, 1, "At risk doesn't wait");
    assert.equal((await digests(ist("10-13", "10:29:00"))).length, 0);
    const [sent, ...more] = await digests(ist("10-13", "10:30:00"));
    assert.equal(more.length, 0);
    assert.equal(sent?.subject, "2 updates on Booking site and patient app");
    assert.match(sent?.text ?? "", /wireframes[\s\S]*clinics are mapped/);
    assert.doesNotMatch(sent?.text ?? "", /before it was on|Photos are late/);
    assert.equal((await db.select().from(workUpdate).where(and(eq(workUpdate.projectId, id), eq(workUpdate.body, "The wireframes are up."))))[0]?.mailedAt?.getTime(), ist("10-13", "10:30:00").getTime());
    // posted after 10:30, it waits for Friday, and there is nothing after that
    await post("Discovery is nearly done.", ist("10-13", "11:00:00"));
    assert.equal((await digests(ist("10-13", "11:05:00"))).length, 0);
    assert.equal((await digests(ist("10-14", "11:00:00"))).length, 0);
    assert.equal((await digests(ist("10-16", "10:35:00")))[0]?.subject, "Discovery is on track");
    assert.equal((await digests(ist("10-20", "10:35:00"))).length, 0);
    assert.equal(digestBefore(ist("10-13", "10:30:00")).getTime(), ist("10-09", "10:30:00").getTime());
  });
});
