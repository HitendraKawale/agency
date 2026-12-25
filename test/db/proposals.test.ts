// Proposals on a real Postgres, one test for each rule in lib/proposals/write.ts: drafting, sending and taking it
// back, what the client may see, asking, and signing. Run: `pnpm test:db` (needs Docker).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { Effect } from "effect";
import { whoIs } from "@/lib/auth/auth";
import type { Database, Db } from "@/lib/db/db";
import { loadPipeline } from "@/lib/db/pipeline";
import { loadPortalProject } from "@/lib/db/portal";
import { acceptance, activity, audit, client, crew, message, project, proposalVersion } from "@/lib/db/schema";
import { loadInbox } from "@/lib/inbox/load";
import { replyToClient, undoReply } from "@/lib/inbox/write";
import type { Mailer } from "@/lib/jobs/mail";
import { drain } from "@/lib/jobs/outbox";
import { handlers } from "@/lib/jobs/tick";
import { buildInbox } from "@/lib/platform/inbox";
import { editProject, type Editor } from "@/lib/projects/edit";
import type { Content } from "@/lib/proposals/content";
import { loadProposal } from "@/lib/proposals/load";
import { proposalPdf } from "@/lib/proposals/pdf";
import { acceptProposal, askAbout, resendProposal, saveDraft, sendProposal, startDraft, undoSend } from "@/lib/proposals/write";
import { addRequest } from "@/lib/requests/add";
import { startHarness } from "./harness";

const aryan: Editor = { id: "aryan", name: "Aryan", initials: "AK" };
const mayank: Editor = { id: "mayank", name: "Mayank", initials: "MK" };
const T0 = new Date("2026-09-15T06:00:00Z");
/** T0 plus `s` seconds, or `d` days */
const at = (s: number) => new Date(T0.getTime() + s * 1000);
const day = (d: number, s = 0) => at(d * 86_400 + s);
const mark = "M10 20 L30 40 L50 20";

/** Lumen's proposal: ₹5,80,000 in three phases, valid until 1 Oct. */
const lumen = (from: Content): Content => ({
  ...from,
  title: "Booking site and patient app",
  intro: "Half the calls to your front desk are people asking for a slot.",
  phases: [
    { id: "discovery", name: "Discovery", startIso: "2026-10-06", endIso: "2026-10-24", note: "", lines: [{ id: "a", title: "Discovery and design", note: "Two clinic visits", pricePaise: 90_000_00 }] },
    { id: "build", name: "Build", startIso: "2026-10-28", endIso: "2026-11-29", note: "", lines: [{ id: "b", title: "Booking site", note: "Live slots", pricePaise: 3_80_000_00 }] },
    { id: "launch", name: "Launch", startIso: "2026-12-01", endIso: "2026-12-16", note: "", lines: [{ id: "c", title: "Testing and launch", note: "Store release", pricePaise: 1_10_000_00 }] },
  ],
  validUntilIso: "2026-10-01",
});

describe("proposals on Postgres", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let db: Database;
  let seq = 0;

  const projectOf = async (id: string) => {
    const [p] = await db.select().from(project).where(eq(project.id, id));
    if (!p) throw new Error(`no project ${id}`);
    return p;
  };
  const record = async (id: string) => {
    const r = await h.run(loadProposal(id));
    if (!r) throw new Error(`no proposal on ${id}`);
    return r;
  };
  const row = async (id: string) => (await h.run(loadPipeline("2026-09-15"))).rows.find((r) => r.id === id);
  const send = (now: Date) => h.run(drain({ reply: handlers.reply, proposal: handlers.proposal }, { now: () => now }));
  /** "ok", or the tag of the error it failed with */
  const failure = <A, E extends { _tag: string }>(e: Effect.Effect<A, E, Db | Mailer>) => h.run(e.pipe(Effect.as("ok"), Effect.catch((x: E) => Effect.succeed(x._tag))));

  /** a new client's project with `lumen` in its draft, ready to send */
  const drafted = async (now = at(0)) => {
    const n = ++seq;
    const email = `priya${n}@lumen.test`;
    const { projectId } = await h.run(
      addRequest({ request: { name: "Dr. Priya Shetty", company: `Lumen Clinics ${n}`, email, details: "Patients book by phone", source: "Call", referrer: "" }, by: aryan, now }),
    );
    await h.run(startDraft({ projectId, by: aryan, now }));
    await edit(projectId, lumen);
    return { projectId, email };
  };
  const edit = async (projectId: string, change: (c: Content) => Content, by = aryan) => {
    const { draft, draftRev } = await record(projectId);
    if (!draft) throw new Error("no draft");
    return h.run(saveDraft({ projectId, draftRev, content: change(draft), by }));
  };
  const sendIt = async (projectId: string, now: Date, by = aryan) => h.run(sendProposal({ projectId, draftRev: (await record(projectId)).draftRev, note: "Here it is.", by, now }));
  /** sent at `now`, and past its undo */
  const sent = async (now = at(10)) => {
    const p = await drafted();
    await sendIt(p.projectId, now);
    await send(new Date(now.getTime() + 11_000));
    return p;
  };
  const sign = (p: { projectId: string; email: string }, more: Partial<Parameters<typeof acceptProposal>[0]> = {}) =>
    acceptProposal({ ...p, version: 1, plan: "fixed", signerName: "Dr. Priya Shetty", company: "Lumen Clinics Pvt. Ltd.", poNumber: "", signature: mark, now: day(1), ...more });
  const asClient = (p: { projectId: string; email: string }, now: Date) => h.run(loadPortalProject(p.projectId, { kind: "client", email: p.email }, now));

  /** the versions `who` can have as a PDF, of 1 and 2 */
  const pdfs = async (projectId: string, email: string, now: Date) => {
    const seen = await h.run(loadPortalProject(projectId, { kind: "client", email }, now));
    return ["1", "2"].filter((v) => seen && proposalPdf(seen, v, "https://blank.test"));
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

  test("a draft gets the client's next number, starts once, and refuses a save made against an older copy", async () => {
    const { projectId } = await drafted();
    const before = await record(projectId);
    assert.equal(before.number, "LC-01");
    await h.run(startDraft({ projectId, by: mayank }));
    assert.equal((await record(projectId)).draftRev, before.draftRev, "starting it again changes nothing");
    await edit(projectId, (c) => ({ ...c, title: "Mayank's title" }), mayank);
    assert.equal(await failure(saveDraft({ projectId, draftRev: before.draftRev, content: lumen(before.draft!), by: aryan })), "StaleEdit");
    assert.equal((await record(projectId)).draft?.title, "Mayank's title");
    const second = await drafted();
    assert.equal((await record(second.projectId)).number, "LC-02");
    assert.equal((await row(projectId))?.proposal?.label, "LC-01, draft");
    assert.equal((await row(projectId))?.step, "request");
  });

  test("an unfinished draft, or a client with no address, can't be sent", async () => {
    const { projectId } = await drafted();
    await edit(projectId, (c) => ({ ...c, payments: c.payments.slice(1) }));
    assert.equal(await failure(sendProposal({ projectId, draftRev: (await record(projectId)).draftRev, note: "", by: aryan, now: at(5) })), "EditRefused");
    const p = await drafted();
    await db.update(client).set({ contactEmail: null }).where(eq(client.id, (await projectOf(p.projectId)).clientId));
    assert.equal(await failure(sendProposal({ projectId: p.projectId, draftRev: (await record(p.projectId)).draftRev, note: "", by: aryan, now: at(5) })), "EditRefused");
    assert.equal((await record(p.projectId)).versions.length, 0);
  });

  test("sending freezes a version, shares the project, moves the Pipeline and emails the client once after 10 seconds", async () => {
    const p = await drafted();
    assert.equal(await whoIs(db, p.email), null);
    await sendIt(p.projectId, at(10));
    const r = await row(p.projectId);
    assert.deepEqual([r?.step, r?.ball, r?.valuePaise, r?.dueIso, r?.proposal?.validUntilIso], ["proposal", "client", 5_80_000_00, "2026-10-01", "2026-10-01"]);
    assert.equal((await whoIs(db, p.email))?.kind, "client");
    assert.equal((await asClient(p, at(15)))?.proposal, null, "the client can't see what can still be undone");
    assert.equal((await send(at(15))).done, 0);
    assert.equal((await send(at(21))).done, 1);
    assert.equal((await send(at(400))).done, 0);
    const mail = h.sent.at(-1);
    assert.deepEqual([mail?.to, mail?.reply_to, mail?.from], [[p.email], "aryan@blank.test", "Aryan at Blank <requests@blankinterfaces.com>"]);
    assert.match(mail?.text ?? "", /Hi Priya,\nHere it is\./);
    assert.match(mail?.text ?? "", /₹5,80,000/);
    assert.match(mail?.text ?? "", new RegExp(`/c/${p.projectId}/proposal`));
    const seen = await asClient(p, at(21));
    assert.deepEqual([seen?.proposal?.moment, seen?.proposal?.canAccept, seen?.draft], ["read", true, null]);
  });

  test("undo takes the version back into the draft and puts the project back; after the email there is no undo", async () => {
    const p = await drafted();
    const was = await projectOf(p.projectId);
    await sendIt(p.projectId, at(10));
    assert.equal(await failure(undoSend({ projectId: p.projectId, version: 1, by: mayank, now: at(12) })), "EditRefused", "only whoever sent it");
    await h.run(undoSend({ projectId: p.projectId, version: 1, by: aryan, now: at(14) }));
    const now = await projectOf(p.projectId);
    assert.deepEqual([now.ownerId, now.ball, now.valuePaise, now.dueOn, now.sharedAt], [was.ownerId, was.ball, was.valuePaise, was.dueOn, was.sharedAt]);
    const r = await record(p.projectId);
    assert.deepEqual([r.versions.length, r.draft?.title], [0, "Booking site and patient app"]);
    assert.equal((await send(at(60))).done, 0);
    assert.ok(!(await db.select().from(activity).where(eq(activity.projectId, p.projectId))).some((a) => /sent version/.test(a.text)));

    await sendIt(p.projectId, at(100));
    assert.equal(await failure(undoSend({ projectId: p.projectId, version: 1, by: aryan, now: at(110) })), "EditRefused", "the client can see it now, though its email hasn't gone");
    await send(at(111));
    assert.equal(await failure(undoSend({ projectId: p.projectId, version: 1, by: aryan, now: at(112) })), "EditRefused");
  });

  test("undo closes the project to the client again when someone has edited it since, and keeps their edit", async () => {
    const p = await drafted();
    await h.run(editProject({ projectId: p.projectId, rev: (await projectOf(p.projectId)).rev, change: { kind: "ball", ball: "client" }, by: aryan }));
    const was = await projectOf(p.projectId);
    await sendIt(p.projectId, at(10));
    await h.run(editProject({ projectId: p.projectId, rev: (await projectOf(p.projectId)).rev, change: { kind: "owner", ownerId: "mayank" }, by: mayank, now: at(12) }));
    await h.run(undoSend({ projectId: p.projectId, version: 1, by: aryan, now: at(14) }));
    const now = await projectOf(p.projectId);
    assert.deepEqual([now.ownerId, now.ball, now.valuePaise, now.dueOn, now.sharedAt], ["mayank", "client", was.valuePaise, was.dueOn, null]);
    assert.ok(was.waitingSince);
    assert.equal(now.waitingSince?.getTime(), was.waitingSince.getTime(), "the client has had it since then, not since the version that never went");
    assert.equal(await whoIs(db, p.email), null, "they can't sign in");
  });

  test("a reply and a version taken back in either order leave the project as it was", async () => {
    for (const [replyFirst, undoReplyFirst] of [[true, true], [true, false], [false, true], [false, false]] as const) {
      const p = await drafted();
      await db.update(project).set({ ownerId: null }).where(eq(project.id, p.projectId));
      const was = await projectOf(p.projectId);
      const reply = async (now: Date) => (await h.run(replyToClient({ projectId: p.projectId, body: "Coming", after: null, by: mayank, now }))).messageId;
      let messageId = 0;
      if (replyFirst) messageId = await reply(at(10));
      await sendIt(p.projectId, at(12));
      if (!replyFirst) messageId = await reply(at(14));
      const undos = [() => h.run(undoReply({ messageId, by: mayank, now: at(16) })), () => h.run(undoSend({ projectId: p.projectId, version: 1, by: aryan, now: at(16) }))];
      for (const undo of undoReplyFirst ? undos : undos.reverse()) await undo();
      const now = await projectOf(p.projectId);
      assert.deepEqual([now.ownerId, now.ball, now.waitingSince, now.valuePaise, now.dueOn, now.sharedAt], [null, was.ball, was.waitingSince, was.valuePaise, was.dueOn, was.sharedAt], `${replyFirst} ${undoReplyFirst}`);
    }
  });

  test("a version whose email is refused says so in the Inbox, and goes on the next try", async () => {
    const p = await drafted();
    await sendIt(p.projectId, at(10));
    h.answers.push(422);
    assert.equal((await send(at(30))).dead, 1);
    assert.equal((await record(p.projectId)).versions[0]?.email, "failed");
    const item = async () => (await h.run(loadInbox(at(60)))).items.find((i) => i.id === p.projectId);
    assert.equal((await item())?.unsent, true);
    await h.run(resendProposal({ projectId: p.projectId, version: 1, by: aryan, now: at(60) }));
    assert.equal((await send(at(61))).done, 1);
    assert.equal(await item(), undefined, "nobody asked anything");
  });

  test("a question lands in the owner's Inbox, the answer is emailed and shows in /c, and the days waited are added", async () => {
    const p = await sent();
    await h.run(askAbout({ ...p, kind: "question", anchor: "Booking site", body: "Can the booking flow be in Hindi?", now: day(2) }));
    const inbox = await h.run(loadInbox(day(2, 60)));
    assert.deepEqual(
      buildInbox(inbox.items, "mine", "aryan").find((g) => g.items.some((i) => i.id === p.projectId))?.id,
      "reply",
    );
    assert.equal(inbox.threads.find((t) => t.id === p.projectId)?.label, `Proposal ${(await record(p.projectId)).number}`);
    assert.deepEqual([(await projectOf(p.projectId)).ball, (await row(p.projectId))?.step], ["us", "proposal"], "a question is not a revision");
    const waiting = await asClient(p, day(4));
    assert.deepEqual([waiting?.proposal?.moment, waiting?.proposal?.untilIso, waiting?.proposal?.canAccept], ["waiting", "2026-10-03", true]);

    await h.run(replyToClient({ projectId: p.projectId, body: "Yes, it can.", after: null, by: mayank, now: day(5) }));
    assert.equal((await asClient(p, day(5, 5)))?.proposal?.moment, "waiting", "not while it can be undone");
    await send(day(5, 11));
    const mail = h.sent.at(-1);
    assert.match(mail?.subject ?? "", /^Your question about proposal LC-/);
    assert.match(mail?.text ?? "", /Can the booking flow be in Hindi\?/);
    const answered = await asClient(p, day(6));
    assert.deepEqual([answered?.proposal?.moment, answered?.proposal?.untilIso, answered?.proposal?.said.at(-1)?.name], ["answered", "2026-10-04", "Mayank"]);

    // on 3 Oct, past the version's own date, it can still be signed, and our side says so too
    const late = new Date("2026-10-03T06:00:00Z");
    const ours = (await h.run(loadPipeline("2026-10-03"))).rows.find((r) => r.id === p.projectId);
    assert.deepEqual([ours?.proposal?.validUntilIso, ours?.dueIso], ["2026-10-04", "2026-10-04"]);
    assert.equal((await asClient(p, late))?.proposal?.untilIso, ours?.proposal?.validUntilIso);
    assert.equal(await failure(sign(p, { now: late })), "ok");
  });

  test("asking for changes is a revision, version 1 still stands, and version 2 replaces it", async () => {
    const p = await sent();
    await h.run(askAbout({ ...p, kind: "changes", anchor: "Dates", body: "Can launch be sooner?", now: day(1) }));
    assert.equal((await row(p.projectId))?.step, "revision");
    assert.equal((await asClient(p, day(1, 60)))?.proposal?.canAccept, true);
    await h.run(startDraft({ projectId: p.projectId, by: aryan, now: day(2) }));
    await edit(p.projectId, (c) => ({ ...c, validUntilIso: "2026-10-10", phases: c.phases.map((x) => (x.id === "launch" ? { ...x, endIso: "2026-12-10" } : x)) }));
    await sendIt(p.projectId, day(2, 60));
    assert.deepEqual(await pdfs(p.projectId, p.email, day(2, 65)), ["1"], "version 2 can still be undone");
    await send(day(2, 80));
    assert.deepEqual(await pdfs(p.projectId, p.email, day(2, 80)), ["1", "2"]);
    assert.deepEqual(await pdfs(p.projectId, "someone@else.test", day(2, 80)), [], "it isn't theirs");
    assert.equal(h.sent.at(-1)?.subject.endsWith("version 2"), true);
    assert.equal((await row(p.projectId))?.step, "proposal");
    assert.equal((await asClient(p, day(3)))?.proposal?.moment, "changed");
    assert.equal(await failure(sign(p, { now: day(3) })), "StaleEdit", "version 1 was replaced while they had it open");
    assert.equal(await failure(sign(p, { version: 2, now: day(3) })), "ok");
  });

  test("a version's late email never follows the next version's, and waits while that one can be undone", async () => {
    const p = await drafted();
    await sendIt(p.projectId, at(10));
    h.answers.push(503);
    assert.equal((await send(at(21))).retried, 1);
    const before = h.sent.length;
    const second = async (now: Date) => {
      await h.run(startDraft({ projectId: p.projectId, by: aryan, now }));
      await sendIt(p.projectId, now);
    };
    const emails = async () => (await record(p.projectId)).versions.map((v) => v.email);

    await second(at(100));
    assert.deepEqual(await send(at(105)), { done: 0, retried: 1, dead: 0 }, "version 2 may still be taken back");
    await h.run(undoSend({ projectId: p.projectId, version: 2, by: aryan, now: at(106) }));
    assert.equal((await send(at(400))).done, 1);
    assert.deepEqual([h.sent.length, await emails()], [before + 1, ["sent"]], "it was, so version 1 goes");

    const q = await drafted();
    await sendIt(q.projectId, at(500));
    h.answers.push(503);
    await send(at(511));
    await h.run(startDraft({ projectId: q.projectId, by: aryan, now: at(520) }));
    await sendIt(q.projectId, at(530));
    await send(at(541));
    await send(at(900));
    const subjects = h.sent.slice(before + 1).map((m) => m.subject.match(/version \d/)?.[0] ?? "version 1");
    assert.deepEqual(subjects, ["version 2"]);
    assert.deepEqual((await record(q.projectId)).versions.map((v) => v.email), ["failed", "sent"]);
    assert.equal(await failure(resendProposal({ projectId: q.projectId, version: 1, by: aryan, now: at(901) })), "EditRefused", "version 2 replaced it");
  });

  test("signing locks it: the price, the step, no second signature, no more versions or questions", async () => {
    const p = await sent();
    await h.run(startDraft({ projectId: p.projectId, by: aryan, now: day(1) }));
    const both = await Promise.all([failure(sign(p)), failure(sign(p))]);
    assert.deepEqual(both.sort(), ["EditRefused", "ok"]);
    const [a] = await db.select().from(acceptance).where(eq(acceptance.projectId, p.projectId));
    assert.deepEqual([a?.pricePaise, a?.plan, a?.company, a?.poNumber, a?.email], [5_80_000_00, "fixed", "Lumen Clinics Pvt. Ltd.", null, p.email]);
    const r = await row(p.projectId);
    assert.deepEqual([r?.step, r?.ball, r?.dueIso], ["accepted", "us", "2026-10-06"]);
    assert.match(r?.proposal?.label ?? "", /version 1, accepted 16 Sep/);
    const after = await record(p.projectId);
    assert.deepEqual([after.draft, after.signed?.signerName], [null, "Dr. Priya Shetty"]);
    assert.equal(await failure(startDraft({ projectId: p.projectId, by: aryan })), "EditRefused");
    assert.equal(await failure(askAbout({ ...p, kind: "changes", anchor: null, body: "One more thing" })), "EditRefused");
    assert.equal((await asClient(p, day(2)))?.proposal?.moment, "accepted");
  });

  test("only the project's own contact can sign, on a shared, open project, in time, with a name and a signature", async () => {
    const p = await sent();
    const other = await sent();
    const refused = async (what: string, more: Partial<Parameters<typeof acceptProposal>[0]>) => assert.equal(await failure(sign(p, more)), "EditRefused", what);
    await refused("another client", { email: other.email });
    await refused("no name", { signerName: "  " });
    await refused("no signature", { signature: "" });
    await refused("not a drawing", { signature: '"><script>' });
    await refused("a price that isn't offered", { plan: "monthly" });
    await refused("after 1 Oct", { now: new Date("2026-10-02T06:00:00Z") });
    const change = async (kind: "unshare" | "pause") => h.run(editProject({ projectId: p.projectId, rev: (await projectOf(p.projectId)).rev, change: { kind }, by: aryan }));
    await change("pause");
    await refused("paused", {});
    await change("unshare");
    await refused("not shared", {});
    assert.equal((await db.select().from(acceptance).where(eq(acceptance.projectId, p.projectId))).length, 0);
  });

  test("a monthly price the client picks is what is agreed, and the Pipeline counts its shortest run", async () => {
    const p = await drafted();
    await edit(p.projectId, (c) => ({ ...c, monthly: { pricePaise: 1_60_000_00, days: 12, months: 4 } }));
    await sendIt(p.projectId, at(10));
    await h.run(sign(p, { plan: "monthly" }));
    assert.equal((await record(p.projectId)).signed?.pricePaise, 1_60_000_00);
    assert.equal((await row(p.projectId))?.valuePaise, 6_40_000_00);
  });

  test("the crew's edits are in the audit, the client's are not, and nothing they asked is lost", async () => {
    const p = await sent();
    await h.run(askAbout({ ...p, kind: "question", anchor: null, body: "Who writes the copy?", now: day(1) }));
    const actions = (await db.select().from(audit).where(eq(audit.projectId, p.projectId)).orderBy(audit.id)).map((a) => a.action);
    assert.deepEqual(actions, ["add", "send proposal"]);
    assert.equal((await db.select().from(message).where(eq(message.projectId, p.projectId))).length, 1);
    assert.equal((await db.select().from(proposalVersion).where(eq(proposalVersion.projectId, p.projectId))).length, 1);
  });
});
