// A change on a real Postgres, as the crew and the client do it (lib/changes/write.ts): from her message to a price, her
// answer, the new end date, and its invoice, with what each side sees and is emailed on the way. Run: `pnpm test:db` (needs Docker).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { desc, eq } from "drizzle-orm";
import { Effect } from "effect";
import type { ChangeFields } from "@/lib/changes/change";
import { readProjectChanges } from "@/lib/changes/load";
import { answerChange, answerFix, resendChange, saveChange, setChangeDone, undoSendChange, withdrawChange } from "@/lib/changes/write";
import type { Database, Db } from "@/lib/db/db";
import { loadPipeline } from "@/lib/db/pipeline";
import { loadPortalProject } from "@/lib/db/portal";
import { activity, audit, change, crew, message, outbox, project } from "@/lib/db/schema";
import { loadInbox } from "@/lib/inbox/load";
import { replyToClient, undoReply } from "@/lib/inbox/write";
import { loadProjectInvoices } from "@/lib/invoices/load";
import { createDraft } from "@/lib/invoices/write";
import type { Mailer } from "@/lib/jobs/mail";
import { drain } from "@/lib/jobs/outbox";
import { handlers } from "@/lib/jobs/tick";
import { istDate } from "@/lib/platform/format";
import { waitingOn } from "@/lib/platform/waiting";
import { editProject, type Editor } from "@/lib/projects/edit";
import type { Content, Plan } from "@/lib/proposals/content";
import { sayToCrew } from "@/lib/projects/desk-write";
import { loadProposal } from "@/lib/proposals/load";
import { acceptProposal, saveDraft, sendProposal, startDraft } from "@/lib/proposals/write";
import { addRequest } from "@/lib/requests/add";
import { readProjectWork } from "@/lib/work/load";
import { askApproval, recordApproval, startWork } from "@/lib/work/write";
import { startHarness } from "./harness";

const aryan: Editor = { id: "aryan", name: "Aryan", initials: "AK" };
const mayank: Editor = { id: "mayank", name: "Mayank", initials: "MK" };
/** a moment in India, 2026 */
const ist = (day: string, time = "12:00:00") => new Date(`2026-${day}T${time}+05:30`);
const HINDI: ChangeFields = { title: "Hindi on the booking flow", body: "The booking screens and the confirmation SMS in Hindi, tested with your HSR team.", lineId: "flow", pricePaise: 42_000_00, days: 4 };

const lumen = (from: Content): Content => ({
  ...from,
  title: "Booking site and patient app",
  intro: "Half the calls to your front desk are people asking for a slot.",
  phases: [
    { id: "build", name: "Build", startIso: "2026-10-06", endIso: "2026-11-29", note: "", lines: [{ id: "flow", title: "Booking flow", note: "English only.", pricePaise: 3_00_000_00 }] },
    { id: "launch", name: "Launch", startIso: "2026-12-01", endIso: "2026-12-16", note: "", lines: [{ id: "live", title: "Go live", note: "", pricePaise: 80_000_00 }] },
  ],
  monthly: { pricePaise: 1_00_000_00, days: 10, months: 4 },
  validUntilIso: "2026-10-10",
});

describe("changes on Postgres", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let db: Database;
  let seq = 0;

  const p = async (id: string) => {
    const [row] = await db.select().from(project).where(eq(project.id, id));
    if (!row) throw new Error(`no project ${id}`);
    return row;
  };
  const row = async (id: string, now: Date) => {
    const r = (await h.run(loadPipeline(istDate(now)))).rows.find((x) => x.id === id);
    if (!r) throw new Error(`no row ${id}`);
    return r;
  };
  const inbox = async (id: string, now: Date) => {
    const data = await h.run(loadInbox(now));
    return { item: data.items.find((i) => i.id === id && !i.answered), thread: data.threads.find((t) => t.id === id) };
  };
  const seen = async (who: { projectId: string; email: string }, now: Date) => h.run(loadPortalProject(who.projectId, { kind: "client", email: who.email }, now));
  const cards = async (id: string, now: Date, priced = true) => {
    const { onUs, onClient } = waitingOn(await row(id, now), (await inbox(id, now)).item, [], istDate(now), priced, await readProjectWork(db, id), await readProjectChanges(db, id));
    return [onUs.map((c) => c.title), onClient.map((c) => c.title)];
  };
  const drainAt = (now: Date) => h.run(drain(handlers, { now: () => now }));
  const failure = <A, E extends { _tag: string }>(e: Effect.Effect<A, E, Db | Mailer>) => h.run(e.pipe(Effect.as("ok"), Effect.catch((x: E) => Effect.succeed(x._tag))));
  const refused = async (what: string, e: Effect.Effect<unknown, { _tag: string }, Db | Mailer>) => assert.equal(await failure(e), "EditRefused", what);

  /** Priya's project, signed on 2 October, with work on from the 6th unless `start` is false */
  const signed = async ({ plan = "fixed", start = true }: { plan?: Plan; start?: boolean } = {}) => {
    const email = `priya${++seq}@lumen.test`;
    const now = ist("10-01");
    const { projectId } = await h.run(addRequest({ request: { name: "Dr. Priya Shetty", company: `Lumen Clinics ${seq}`, email, details: "Patients book by phone", source: "Call", referrer: "" }, by: aryan, now }));
    await h.run(startDraft({ projectId, by: aryan, now }));
    const r = await h.run(loadProposal(projectId));
    if (!r?.draft) throw new Error("no draft");
    const { draftRev } = await h.run(saveDraft({ projectId, draftRev: r.draftRev, content: lumen(r.draft), by: aryan, now }));
    await h.run(sendProposal({ projectId, draftRev, note: "Here it is.", by: aryan, now }));
    await h.run(acceptProposal({ projectId, email, version: 1, plan, signerName: "Dr. Priya Shetty", company: "Lumen Clinics Pvt. Ltd.", poNumber: "", signature: "M10 20 L30 40 L50 20", now: ist("10-02") }));
    if (start) await h.run(startWork({ projectId, rev: (await p(projectId)).rev, by: aryan, now: ist("10-06") }));
    await drainAt(ist("10-06", "12:01:00"));
    return { projectId, email };
  };
  const send = (projectId: string, now: Date, over: Partial<ChangeFields> = {}, by = mayank) => h.run(saveChange({ projectId, of: null, messageId: null, fields: { ...HINDI, ...over }, send: true, by, now }));

  before(async () => {
    h = await startHarness();
    db = await h.db();
    await db.update(crew).set({ email: "aryan@blank.test" }).where(eq(crew.id, "aryan"));
    await db.update(crew).set({ email: "mayank@blank.test" }).where(eq(crew.id, "mayank"));
  });
  after(async () => {
    await h?.stop();
  });

  test("from her message to a price she accepts, the new date, the work and its invoice", async () => {
    const who = await signed();
    const { projectId: id } = who;
    await h.run(sayToCrew({ ...who, about: "Build", body: "Can the booking flow be in Hindi?", now: ist("10-20") }));
    const asked = await inbox(id, ist("10-20", "13:00:00"));
    assert.deepEqual([asked.item?.asks, asked.thread?.signed?.lines.map((l) => l.label), asked.thread?.signed?.ends], [true, ["Booking flow", "Go live"], { phase: "Build", endIso: "2026-11-29" }]);
    const messageId = Number(asked.item?.messageId?.replace("message-", ""));

    // P: Mayank keeps a draft, which Priya can't see and nobody is emailed about
    const draft = await h.run(saveChange({ projectId: id, of: null, messageId, fields: { ...HINDI, body: "" }, send: false, by: mayank, now: ist("10-20", "13:00:00") }));
    assert.deepEqual([(await seen(who, ist("10-21")))?.changes, (await p(id)).ball], [[], "us"]);
    assert.equal((await db.select().from(outbox).where(eq(outbox.key, `change:${draft.id}`))).length, 0);
    assert.deepEqual(await cards(id, ist("10-20", "13:01:00")), [["Priya's message", "Build", HINDI.title], []]);
    await refused("not without what they get", saveChange({ projectId: id, of: draft, messageId, fields: { ...HINDI, body: "" }, send: true, by: mayank, now: ist("10-20", "14:00:00") }));
    assert.equal(await failure(saveChange({ projectId: id, of: null, messageId, fields: HINDI, send: false, by: aryan, now: ist("10-20", "14:00:00") })), "StaleEdit", "one message, one price");

    // he sends it, takes it back, and sends it again
    const first = await h.run(saveChange({ projectId: id, of: draft, messageId, fields: HINDI, send: true, by: mayank, now: ist("10-20", "15:00:00") }));
    assert.deepEqual([(await p(id)).ball, (await p(id)).waitingSince?.getTime()], ["client", ist("10-20", "15:00:00").getTime()]);
    assert.deepEqual((await seen(who, ist("10-20", "15:00:05")))?.changes, [], "not while he can take it back");
    await refused("nor can she answer it", answerChange({ ...who, id: first.id, accept: true, toIso: "2026-12-03", now: ist("10-20", "15:00:05") }));
    await refused("it isn't Aryan's", undoSendChange({ ...first, by: aryan, now: ist("10-20", "15:00:05") }));
    await h.run(undoSendChange({ ...first, by: mayank, now: ist("10-20", "15:00:06") }));
    assert.deepEqual([(await p(id)).ball, (await p(id)).waitingSince, (await readProjectChanges(db, id))[0]?.state], ["us", null, "draft"]);
    assert.equal((await db.select().from(activity).where(eq(activity.projectId, id))).some((a) => a.text.includes("sent Priya a price")), false);
    const sent = await h.run(saveChange({ projectId: id, of: { id: first.id, rev: first.rev + 1 }, messageId, fields: HINDI, send: true, by: mayank, now: ist("10-20", "16:00:00") }));
    assert.equal((await drainAt(ist("10-20", "16:00:09"))).done, 0);
    await drainAt(ist("10-20", "16:00:11"));
    const mail = h.sent.at(-1);
    assert.deepEqual([mail?.to, mail?.subject, mail?.reply_to], [[who.email], "Hindi on the booking flow, ₹42,000", "mayank@blank.test"]);
    assert.match(mail?.text ?? "", /Project comes to\s+₹4,22,000/);
    assert.match(mail?.text ?? "", /Build ends\s+3 Dec\s+Was\s+29 Nov/);
    assert.match(mail?.text ?? "", /Version 1, Booking flow: English only/);
    assert.match(mail?.text ?? "", new RegExp(`/c/${id}/changes/${sent.id}`));
    await refused("too late", undoSendChange({ ...sent, by: mayank, now: ist("10-20", "16:00:12") }));

    // both sides say it waits on her, and her message says it is priced
    const at = ist("10-20", "17:00:00");
    assert.deepEqual(await cards(id, at), [["Build"], [HINDI.title]]);
    const now = await inbox(id, at);
    assert.equal(now.item, undefined, "the price answered her");
    const said = now.thread?.entries.find((e) => e.id === `message-${messageId}`);
    assert.deepEqual(said?.kind === "message" && [said.state, said.verdict], ["priced", "Change, Hindi on the booking flow. Waiting for Priya since 20 Oct"]);
    const hers = await seen(who, at);
    assert.deepEqual([hers?.changes[0]?.state, hers?.work?.phases[0]?.endIso], ["sent", "2026-11-29"]);
    await refused("work on it hasn't been agreed", setChangeDone({ ...sent, done: true, by: mayank, now: at }));

    // the date moves under her while the page is open; then she accepts what she sees
    assert.equal(await failure(answerChange({ ...who, id: sent.id, accept: true, toIso: "2026-12-01", now: ist("10-21") })), "StaleEdit");
    await h.run(answerChange({ ...who, id: sent.id, accept: true, toIso: "2026-12-03", now: ist("10-21") }));
    await refused("once", answerChange({ ...who, id: sent.id, accept: false, toIso: null, now: ist("10-21", "12:00:01") }));
    const after = await p(id);
    assert.deepEqual([after.ball, after.waitingSince, after.valuePaise, after.dueOn], ["us", null, 4_22_000_00, "2026-12-03"]);
    const work = await readProjectWork(db, id);
    assert.deepEqual(work?.phases.map((x) => [x.endIso, x.agreedEndIso]), [["2026-12-03", "2026-11-29"], ["2026-12-16", "2026-12-16"]]);
    assert.equal((await seen(who, ist("10-21", "12:00:01")))?.changes[0]?.state, "accepted", "her own answer shows at once");
    const news = (await inbox(id, ist("10-21", "13:00:00"))).item;
    assert.deepEqual([news?.kind, news?.line], ["event", "Priya accepted Hindi on the booking flow"]);
    assert.deepEqual((await cards(id, ist("10-21", "13:00:00")))[0], ["Build", HINDI.title]);

    // it is done, and invoiced once
    const { rev } = (await readProjectChanges(db, id))[0] ?? { rev: -1 };
    const done = await h.run(setChangeDone({ id: sent.id, rev, done: true, by: mayank, now: ist("11-10") }));
    assert.equal((await seen(who, ist("11-10", "12:00:05")))?.changes[0]?.state, "accepted");
    assert.equal((await seen(who, ist("11-10", "12:00:11")))?.changes[0]?.state, "done");
    await h.run(setChangeDone({ id: sent.id, rev: done.rev, done: false, by: mayank, now: ist("11-10", "12:00:12") }));
    const books = async () => h.run(loadProjectInvoices(id, ist("11-11")));
    const paymentId = `change:${sent.id}`;
    assert.deepEqual((await books())?.toBill.billables.map((b) => b.paymentId), ["design", "golive", paymentId]);
    const bill = () => createDraft({ projectId: id, bills: { paymentId }, poNumber: "", by: aryan, now: ist("11-11") });
    await h.run(bill());
    const [made] = (await books())?.invoices ?? [];
    assert.deepEqual([made?.title, made?.totalPaise, made?.facts.note], [HINDI.title, 42_000_00, `A change to proposal ${(await h.run(loadProposal(id)))?.number}, accepted by Dr. Priya Shetty on 21 Oct 2026.\nNot covered by version 1, Booking flow: English only.`]);
    assert.equal(await failure(bill()), "StaleEdit", "never twice");
    assert.deepEqual((await books())?.toBill.billables.map((b) => b.paymentId), ["design", "golive"]);
    const actions = (await db.select({ action: audit.action }).from(audit).where(eq(audit.projectId, id))).map((a) => a.action);
    for (const action of ["draft change", "send change", "undo send change", "change done", "change not done"]) assert.ok(actions.includes(action), action);
  });

  test("not now and withdrawn change nothing about the work, and the message can be priced again", async () => {
    const who = await signed();
    const { projectId: id } = who;
    await h.run(sayToCrew({ ...who, about: null, body: "And Kannada?", now: ist("10-20") }));
    const [m] = await db.select({ id: message.id }).from(message).where(eq(message.projectId, id)).orderBy(desc(message.id)).limit(1);
    const price = (now: Date) => h.run(saveChange({ projectId: id, of: null, messageId: m?.id ?? 0, fields: HINDI, send: true, by: aryan, now }));
    const a = await price(ist("10-20", "13:00:00"));
    await refused("someone who can't write to clients can only delete drafts", withdrawChange({ ...a, onlyDraft: true, by: mayank, now: ist("10-20", "14:00:00") }));
    await h.run(withdrawChange({ ...a, by: aryan, now: ist("10-20", "14:00:00") }));
    const from = h.sent.length;
    await drainAt(ist("10-20", "14:01:00"));
    assert.equal(h.sent.slice(from).filter((x) => x.subject.startsWith("Hindi")).length, 0, "its email never goes");
    assert.deepEqual([(await p(id)).ball, (await inbox(id, ist("10-20", "15:00:00"))).item?.asks], ["us", true], "her message still needs an answer");
    await refused("withdrawn", answerChange({ ...who, id: a.id, accept: true, toIso: "2026-12-03", now: ist("10-20", "15:00:00") }));

    const b = await price(ist("10-20", "16:00:00"));
    await h.run(answerChange({ ...who, id: b.id, accept: false, toIso: null, now: ist("10-21") }));
    const after = await p(id);
    assert.deepEqual([after.ball, after.valuePaise, (await readProjectWork(db, id))?.phases[0]?.endIso], ["us", 3_80_000_00, "2026-11-29"]);
    assert.equal((await inbox(id, ist("10-21", "13:00:00"))).item?.line, "Priya said not now to Hindi on the booking flow");
    assert.deepEqual((await h.run(loadProjectInvoices(id, ist("10-22"))))?.toBill.billables.map((x) => x.paymentId), ["design", "golive"]);
    const c = await h.run(saveChange({ projectId: id, of: null, messageId: m?.id ?? 0, fields: { ...HINDI, pricePaise: 30_000_00 }, send: false, by: aryan, now: ist("10-22") }));
    await h.run(withdrawChange({ ...c, onlyDraft: true, by: mayank, now: ist("10-22") }));
    assert.deepEqual((await readProjectChanges(db, id)).map((x) => x.state), ["declined", "withdrawn"], "a draft is deleted");
  });

  test("a price withdrawn before she could see it never reaches her page", async () => {
    const who = await signed();
    const { projectId: id } = who;
    const a = await send(id, ist("10-20"), {}, aryan);
    await h.run(withdrawChange({ ...a, by: aryan, now: ist("10-20", "12:00:04") }));
    const from = h.sent.length;
    await drainAt(ist("10-20", "12:00:20"));
    assert.deepEqual([h.sent.length - from, (await seen(who, ist("10-20", "12:00:30")))?.changes], [0, []]);
    assert.equal((await readProjectChanges(db, id))[0]?.state, "withdrawn", "the crew still has it");

    const b = await send(id, ist("10-21"), {}, aryan);
    await h.run(withdrawChange({ ...b, by: aryan, now: ist("10-21", "12:00:10") }));
    assert.deepEqual((await seen(who, ist("10-21", "12:00:30")))?.changes.map((c) => c.state), ["withdrawn"], "one she could see says it was taken back");
  });

  test("prices taken back or withdrawn before she could see them leave her clock as it was, in any order", async () => {
    const hitendra: Editor = { id: "hitendra", name: "Hitendra", initials: "HK" };
    await db.update(crew).set({ email: "hitendra@blank.test" }).where(eq(crew.id, "hitendra"));
    const people = [aryan, mayank, hitendra];
    for (const take of [withdrawChange, undoSendChange])
      for (const asked of [true, false])
        for (const order of [[0], [0, 1], [1, 0], [0, 1, 2], [1, 0, 2], [2, 0, 1]]) {
          const { projectId: id } = await signed();
          if (asked) await h.run(askApproval({ projectId: id, rev: (await p(id)).rev, phaseId: "build", by: aryan, now: ist("10-06", "13:00:00") }));
          const sent: { id: number; rev: number; by: Editor }[] = [];
          for (const by of people.slice(0, order.length)) sent.push({ ...(await send(id, ist("11-01", `12:00:0${sent.length}`), {}, by)), by });
          for (const which of order) {
            const c = sent[which];
            assert.ok(c);
            await h.run(take({ ...c, now: ist("11-01", "12:00:05") }));
          }
          const { ball, waitingSince } = await p(id);
          assert.deepEqual([ball, waitingSince?.getTime()], asked ? ["client", ist("10-06", "13:00:00").getTime()] : ["us", undefined], `${take === withdrawChange ? "withdrawn" : "undone"} ${order.join("")} ${asked}`);
        }
  });

  test("a price withdrawn once she could see it starts her clock again, and one someone moved on from is left alone", async () => {
    const { projectId: id } = await signed();
    await h.run(askApproval({ projectId: id, rev: (await p(id)).rev, phaseId: "build", by: aryan, now: ist("10-06", "13:00:00") }));
    const a = await send(id, ist("11-01"), {}, aryan);
    await h.run(withdrawChange({ ...a, by: aryan, now: ist("11-01", "12:00:10") }));
    assert.equal((await p(id)).waitingSince?.getTime(), ist("11-01").getTime());
    const b = await send(id, ist("11-02"), {}, aryan);
    await h.run(editProject({ projectId: id, rev: (await p(id)).rev, change: { kind: "ball", ball: "us" }, by: mayank, now: ist("11-02", "12:00:03") }));
    await h.run(withdrawChange({ ...b, by: aryan, now: ist("11-02", "12:00:05") }));
    assert.equal((await p(id)).ball, "us");
  });

  test("a price settled while another could still be taken back doesn't leave the move with her", async () => {
    const seenAt = ist("11-01");
    const moved = async (id: string) => {
      const { ball, waitingSince } = await p(id);
      return [ball, waitingSince?.getTime()];
    };
    // the first price is withdrawn, or she says not now to it, inside the second one's 10 seconds; then the second goes too
    for (const settle of ["withdrawn", "declined"])
      for (const take of [undoSendChange, withdrawChange])
        for (const asked of [false, true]) {
          const who = await signed();
          const { projectId: id } = who;
          if (asked) await h.run(askApproval({ projectId: id, rev: (await p(id)).rev, phaseId: "build", by: aryan, now: ist("10-06", "13:00:00") }));
          const a = await send(id, seenAt, {}, aryan);
          const b = await send(id, ist("11-02"), {}, mayank);
          if (settle === "withdrawn") await h.run(withdrawChange({ ...a, by: aryan, now: ist("11-02", "12:00:03") }));
          else await h.run(answerChange({ ...who, id: a.id, accept: false, toIso: null, now: ist("11-02", "12:00:03") }));
          assert.equal((await p(id)).ball, "client", "the second price is on its way to her");
          await h.run(take({ ...b, by: mayank, now: ist("11-02", "12:00:06") }));
          const [ball, since] = await moved(id);
          assert.equal(ball, asked ? "client" : "us", `${settle} ${take === undoSendChange ? "undone" : "withdrawn"} ${asked}`);
          assert.equal(since === undefined, !asked);
        }

    // her clock may have started again in between, by a hold that was let go; a move we gave her by hand stays hers
    const edit = async (id: string, change: Parameters<typeof editProject>[0]["change"], now: Date) => h.run(editProject({ projectId: id, rev: (await p(id)).rev, change, by: aryan, now }));
    for (const take of [undoSendChange, withdrawChange]) {
      const one = (await signed()).projectId;
      const only = await send(one, seenAt, {}, mayank);
      await edit(one, { kind: "hold" }, ist("11-01", "12:00:02"));
      await edit(one, { kind: "release" }, ist("11-01", "12:00:04"));
      await h.run(take({ ...only, by: mayank, now: ist("11-01", "12:00:06") }));
      assert.deepEqual(await moved(one), ["us", undefined], "held and let go inside its 10 seconds");

      for (const byHand of [false, true]) {
        const { projectId: id } = await signed();
        const a = await send(id, seenAt, {}, aryan);
        if (byHand) {
          await edit(id, { kind: "ball", ball: "us" }, ist("11-01", "13:00:00"));
          await edit(id, { kind: "ball", ball: "client" }, ist("11-01", "13:00:05"));
        } else {
          await edit(id, { kind: "hold" }, ist("11-01", "13:00:00"));
          await edit(id, { kind: "release" }, ist("11-01", "14:00:00"));
        }
        const b = await send(id, ist("11-02"), {}, mayank);
        await h.run(withdrawChange({ ...a, by: aryan, now: ist("11-02", "12:00:03") }));
        await h.run(take({ ...b, by: mayank, now: ist("11-02", "12:00:06") }));
        assert.equal((await p(id)).ball, byHand ? "client" : "us", `by hand: ${byHand}`);
      }
    }

    // with a reply after both: undoing it last can't bring the settled price's turn back either
    const { projectId: id } = await signed();
    const a = await send(id, seenAt, {}, aryan);
    const b = await send(id, ist("11-02"), {}, mayank);
    const { messageId } = await h.run(replyToClient({ projectId: id, body: "Hello", after: null, by: aryan, now: ist("11-02", "12:00:01") }));
    await h.run(withdrawChange({ ...a, by: aryan, now: ist("11-02", "12:00:03") }));
    await h.run(undoSendChange({ ...b, by: mayank, now: ist("11-02", "12:00:05") }));
    await h.run(undoReply({ messageId, by: aryan, now: ist("11-02", "12:00:07") }));
    assert.deepEqual(await moved(id), ["us", undefined]);

    // and one she can still answer keeps it with her, from when she got it
    const open = await signed();
    await send(open.projectId, seenAt, {}, aryan);
    const c = await send(open.projectId, ist("11-02"), {}, mayank);
    await h.run(undoSendChange({ ...c, by: mayank, now: ist("11-02", "12:00:05") }));
    assert.deepEqual(await moved(open.projectId), ["client", seenAt.getTime()]);
    // their emails, out of the way of the tests after this one
    for (let i = 0; i < 3; i++) await drainAt(ist("11-02", "12:00:30"));
  });

  test("a reply and a price taken back in either order leave whose move it is as it was", async () => {
    for (const replyFirst of [true, false])
      for (const undoReplyFirst of [true, false]) {
        const { projectId: id } = await signed();
        await h.run(askApproval({ projectId: id, rev: (await p(id)).rev, phaseId: "build", by: aryan, now: ist("10-06", "13:00:00") }));
        const reply = async (time: string) => (await h.run(replyToClient({ projectId: id, body: "Hello", after: null, by: aryan, now: ist("11-01", time) }))).messageId;
        let messageId = replyFirst ? await reply("12:00:00") : 0;
        const c = await send(id, ist("11-01", "12:00:01"));
        if (!replyFirst) messageId = await reply("12:00:02");
        const undos = [() => h.run(undoReply({ messageId, by: aryan, now: ist("11-01", "12:00:05") })), () => h.run(undoSendChange({ ...c, by: mayank, now: ist("11-01", "12:00:05") }))];
        for (const undo of undoReplyFirst ? undos : undos.reverse()) await undo();
        const { ball, waitingSince } = await p(id);
        assert.deepEqual([ball, waitingSince?.getTime()], ["client", ist("10-06", "13:00:00").getTime()], `${replyFirst} ${undoReplyFirst}`);
      }
  });

  test("whose move it is counts everything she still owes", async () => {
    const who = await signed();
    const { projectId: id } = who;
    await h.run(askApproval({ projectId: id, rev: (await p(id)).rev, phaseId: "build", by: aryan, now: ist("11-01") }));
    const a = await send(id, ist("11-02"));
    await h.run(answerChange({ ...who, id: a.id, accept: false, toIso: null, now: ist("11-03") }));
    assert.equal((await p(id)).ball, "client", "Build still waits for her");
    await h.run(recordApproval({ projectId: id, rev: (await p(id)).rev, phaseId: "build", by: aryan, now: ist("11-04") }));

    // Launch is on now, so that is the end that moves, and a reply doesn't take the price off her
    const b = await send(id, ist("11-05"));
    await h.run(sayToCrew({ ...who, about: null, body: "Does that include SMS?", now: ist("11-06") }));
    assert.equal((await p(id)).ball, "us");
    await h.run(replyToClient({ projectId: id, body: "It does.", after: null, by: aryan, now: ist("11-06", "13:00:00") }));
    assert.equal((await p(id)).ball, "client");
    await h.run(answerChange({ ...who, id: b.id, accept: true, toIso: "2026-12-20", now: ist("11-07") }));
    assert.deepEqual((await readProjectWork(db, id))?.phases.map((x) => x.endIso), ["2026-11-29", "2026-12-20"]);
  });

  test("before work starts the last phase moves, and a monthly plan bills it beside its months", async () => {
    const who = await signed({ plan: "monthly", start: false });
    const { projectId: id } = who;
    const a = await send(id, ist("10-04"));
    await drainAt(ist("10-04", "12:00:11"));
    assert.doesNotMatch(h.sent.at(-1)?.text ?? "", /project comes to/);
    await h.run(answerChange({ ...who, id: a.id, accept: true, toIso: "2026-12-20", now: ist("10-05") }));
    const after = await p(id);
    assert.deepEqual([after.valuePaise, after.dueOn], [4_42_000_00, "2026-10-06"], "it is still due to start");
    assert.deepEqual((await h.run(loadProjectInvoices(id, ist("10-05"))))?.toBill.billables.map((x) => x.paymentId), ["month:2", `change:${a.id}`]);
  });

  test("a fix is answered as a reply that names the line, and is never priced", async () => {
    const who = await signed();
    const { projectId: id } = who;
    await h.run(sayToCrew({ ...who, about: null, body: "The slot picker skips Sundays.", now: ist("10-20") }));
    await refused("not a line they signed", answerFix({ projectId: id, lineId: "nope", after: null, by: aryan, now: ist("10-20", "13:00:00") }));
    await h.run(answerFix({ projectId: id, lineId: "flow", after: null, by: aryan, now: ist("10-20", "13:00:00") }));
    await drainAt(ist("10-20", "13:00:11"));
    assert.match(h.sent.at(-1)?.text ?? "", /Fix, no charge, covered by Booking flow\./);
    assert.deepEqual([await readProjectChanges(db, id), (await inbox(id, ist("10-20", "14:00:00"))).item], [[], undefined]);
    await refused("a change with no price", saveChange({ projectId: id, of: null, messageId: null, fields: { ...HINDI, pricePaise: 0 }, send: false, by: aryan }));
  });

  test("only on a signed, open, shared project, and only its own client answers", async () => {
    const [who, other] = [await signed(), await signed()];
    const { projectId: id } = who;
    const fresh = await h.run(addRequest({ request: { name: "Neha Rao", company: "Tidal", email: "neha@tidal.test", details: "A site", source: "Call", referrer: "" }, by: aryan, now: ist("10-01") }));
    await refused("not signed", saveChange({ projectId: fresh.projectId, of: null, messageId: null, fields: HINDI, send: false, by: aryan }));
    await refused("another line", saveChange({ projectId: id, of: null, messageId: null, fields: { ...HINDI, lineId: "x" }, send: false, by: aryan }));
    const a = await send(id, ist("10-20"));
    await refused("another client", answerChange({ projectId: id, email: other.email, id: a.id, accept: true, toIso: "2026-12-03", now: ist("10-21") }));
    await refused("another client's project", answerChange({ ...other, id: a.id, accept: true, toIso: "2026-12-03", now: ist("10-21") }));
    assert.equal((await seen(other, ist("10-21")))?.changes.length, 0);
    await h.run(editProject({ projectId: id, rev: (await p(id)).rev, change: { kind: "pause" }, by: aryan, now: ist("10-22") }));
    await refused("paused", answerChange({ ...who, id: a.id, accept: true, toIso: "2026-12-03", now: ist("10-23") }));
    await refused("paused for us", withdrawChange({ ...a, by: aryan, now: ist("10-23") }));
    await h.run(editProject({ projectId: other.projectId, rev: (await p(other.projectId)).rev, change: { kind: "unshare" }, by: aryan, now: ist("10-22") }));
    await refused("she couldn't open it", saveChange({ projectId: other.projectId, of: null, messageId: null, fields: HINDI, send: true, by: aryan, now: ist("10-23") }));
    assert.equal((await db.select().from(change).where(eq(change.projectId, other.projectId))).length, 0, "and nothing is left behind");
  });

  test("an email that fails says so on the Client page, and goes again", async () => {
    const { projectId: id } = await signed();
    await drainAt(ist("10-19"));
    const a = await send(id, ist("10-20"));
    h.answers.push(422);
    await drainAt(ist("10-20", "12:00:11"));
    assert.deepEqual((await cards(id, ist("10-20", "13:00:00")))[0], ["Build", `Email about ${HINDI.title}`]);
    await h.run(resendChange({ ...a, by: aryan, now: ist("10-20", "13:00:00") }));
    assert.equal((await drainAt(ist("10-20", "13:00:01"))).done, 1);
    assert.equal((await readProjectChanges(db, id))[0]?.mailed, "sent");
  });
});
