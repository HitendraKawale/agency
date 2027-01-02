// A project's own pages on a real Postgres, as the crew and the client press their buttons (lib/projects/press.ts) and as
// both read them back (lib/projects/desk-load.ts, `settle`): what each side is asked for, what the other has and hasn't
// seen, and the emails on the way. Run: `pnpm test:db` (needs Docker).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { and, eq } from "drizzle-orm";
import { Effect } from "effect";
import type { ChangeFields } from "@/lib/changes/change";
import { saveChange, undoSendChange } from "@/lib/changes/write";
import type { Database, Db } from "@/lib/db/db";
import { activity, attachment, audit, change, crew, message, paymentClaim, project, projectCrew } from "@/lib/db/schema";
import { loadInbox } from "@/lib/inbox/load";
import { addNote, replyToClient } from "@/lib/inbox/write";
import { noBilling } from "@/lib/invoices/details";
import { loadProjectInvoices, readInvoices } from "@/lib/invoices/load";
import { reminderDue } from "@/lib/invoices/remind";
import { issueInvoice, recordPayment, saveBilling, saveBusiness } from "@/lib/invoices/write";
import type { Mailer } from "@/lib/jobs/mail";
import { drain } from "@/lib/jobs/outbox";
import { handlers } from "@/lib/jobs/tick";
import { settle, type Act } from "@/lib/platform/desk";
import { addDays, istDate } from "@/lib/platform/format";
import { groupOf } from "@/lib/platform/inbox";
import { readDesk } from "@/lib/projects/desk-load";
import { editProject, type Editor } from "@/lib/projects/edit";
import { createDoc, loadDoc, saveDoc, setDocRemoved } from "@/lib/projects/docs";
import { loadMyWork } from "@/lib/projects/my-work";
import { dropUnsent, keepFile, loadFile, mayOpen } from "@/lib/projects/files";
import { pressClient, pressCrew, undoPress, type Press } from "@/lib/projects/press";
import type { Content } from "@/lib/proposals/content";
import { loadProposal } from "@/lib/proposals/load";
import { acceptProposal, saveDraft, sendProposal, startDraft } from "@/lib/proposals/write";
import { addRequest } from "@/lib/requests/add";
import { startWork } from "@/lib/work/write";
import { startHarness } from "./harness";

const aryan: Editor = { id: "aryan", name: "Aryan", initials: "AK" };
const mayank: Editor = { id: "mayank", name: "Mayank", initials: "MK" };
/** a moment in India, 2026 */
const ist = (day: string, time = "12:00:00") => new Date(`2026-${day}T${time}+05:30`);
const PAYMENT: ChangeFields = { title: "Online payment", body: "Parents pay by UPI or card when they book.", lineId: "booking", pricePaise: 60_000_00, days: 5 };
const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
const say = (text: string, more: Partial<Extract<Act, { kind: "say" }>> = {}) => ({ kind: "say" as const, text, about: null, pieces: [], ...more });

const tidepool = (from: Content): Content => ({
  ...from,
  title: "Swim school bookings",
  intro: "Parents call to book.",
  phases: [
    { id: "design", name: "Design", startIso: "2026-10-05", endIso: "2026-10-16", note: "", lines: [{ id: "screens", title: "Every screen", note: "", pricePaise: 1_00_000_00 }] },
    { id: "build", name: "Build", startIso: "2026-10-19", endIso: "2026-11-13", note: "", lines: [{ id: "booking", title: "Booking", note: "Without payment.", pricePaise: 3_00_000_00 }] },
  ],
  needs: [{ id: "timetable", label: "The timetable", dateIso: "2026-10-07" }],
  validUntilIso: "2026-10-10",
});

describe("a project's own pages on Postgres", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let db: Database;
  let seq = 0;

  const read = async (id: string, now: Date, as: "crew" | "client" | "unpriced" = "crew") => {
    const stored = await readDesk(db, id, as === "client" ? { kind: "client", settled: new Date(now.getTime() - 10_000) } : { kind: "crew", priced: as === "crew" }, now);
    assert.ok(stored);
    const books = as === "unpriced" ? [] : await readInvoices(db, istDate(now), id);
    const money = { invoices: books.filter((i) => i.number && i.kind === "invoice"), toInvoice: [], tax: { word: "No GST" as const, why: "" } };
    return { ...stored, ...settle({ facts: stored.facts, money, changes: stored.changes, record: null, todayIso: istDate(now) }, stored.deeds) };
  };
  const turns = async (id: string, now: Date) => (await read(id, now, "client")).turns.map((t) => `${t.kind} ${t.kind === "change" ? t.change.title : t.kind === "try" ? t.strand.title : t.kind === "need" ? t.task.title : t.kind === "pay" ? t.invoice.title : ""}`.trim());
  const turnsOf = async (id: string, now: Date) => (await read(id, now, "client")).turns;
  const opened = async (id: string, now: Date, as: "crew" | "client" = "crew") => (await read(id, now, as)).open.map((o) => o.text);
  const p = async (id: string) => (await db.select().from(project).where(eq(project.id, id)))[0]!;
  const seen = async (id: string, now: Date, endsIso?: string | null) => ({ rev: (await p(id)).rev, lastReply: (await read(id, now)).lastReply, endsIso });
  const ours = async (id: string, act: Press["act"], now: Date, by = aryan) => h.run(pressCrew({ projectId: id, act, seen: await seen(id, now), by, now }));
  const theirs = async (who: { projectId: string; email: string }, act: Press["act"], now: Date, endsIso?: string | null) => h.run(pressClient({ ...who, act, seen: await seen(who.projectId, now, endsIso), now }));
  const failure = <A, E extends { _tag: string }>(e: Effect.Effect<A, E, Db | Mailer>) => h.run(e.pipe(Effect.as("ok"), Effect.catch((x: E) => Effect.succeed(x._tag))));
  const mailed = async (now: Date) => {
    const from = h.sent.length;
    await h.run(drain(handlers, { now: () => now }));
    return h.sent.slice(from);
  };
  const item = async (id: string, now: Date) => (await h.run(loadInbox(now))).items.find((i) => i.id === id && !i.answered);

  /** Meera's project: signed on 2 October and, unless `start` is false, with Design on from the 5th. */
  const signed = async (start = true) => {
    const email = `meera${++seq}@tidepool.test`;
    const now = ist("10-01");
    const { projectId } = await h.run(addRequest({ request: { name: "Meera Nair", company: `Tidepool ${seq}`, email, details: "A swim school", source: "Call", referrer: "" }, by: aryan, now }));
    await h.run(startDraft({ projectId, by: aryan, now }));
    const r = await h.run(loadProposal(projectId));
    assert.ok(r?.draft);
    const { draftRev } = await h.run(saveDraft({ projectId, draftRev: r.draftRev, content: tidepool(r.draft), by: aryan, now }));
    // each thing at a moment of its own, as they are: that is how a line of the history is known by what wrote it
    await h.run(sendProposal({ projectId, draftRev, note: "Here it is.", by: aryan, now: ist("10-01", "15:00:00") }));
    await h.run(acceptProposal({ projectId, email, version: 1, plan: "fixed", signerName: "Meera Nair", company: "Tidepool Pvt. Ltd.", poNumber: "", signature: "M10 20 L30 40 L50 20", now: ist("10-02") }));
    if (start) await h.run(startWork({ projectId, rev: (await p(projectId)).rev, by: aryan, now: ist("10-05") }));
    await mailed(ist("10-05", "12:01:00"));
    return { projectId, email };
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

  test("two questions from her, each open on every page until it has its own answer", async () => {
    const who = await signed();
    const { projectId: id } = who;
    await theirs(who, say("Can it be blue?", { about: "Design" }), ist("10-06"));
    await theirs(who, say("Who owns the domain?"), ist("10-06", "12:05:00"));
    assert.deepEqual(await opened(id, ist("10-06", "13:00:00")), ["Can it be blue?", "Who owns the domain?"]);
    assert.equal((await item(id, ist("10-06", "13:00:00")))?.line, "Who owns the domain?");

    // something of ours that answers neither leaves both open, and the move ours
    const [blue, domain] = (await read(id, ist("10-06", "13:00:00"))).open;
    assert.ok(blue && domain);
    await ours(id, say("Design moves fast this week."), ist("10-06", "13:00:00"));
    assert.deepEqual([(await opened(id, ist("10-06", "13:01:00"))).length, (await p(id)).ball], [2, "us"]);
    const [news] = await mailed(ist("10-06", "13:00:11"));
    assert.deepEqual([news?.subject, /You wrote/.test(news?.text ?? "")], ["About your project", false]);

    // the newer one answered: the older is what the Inbox shows next
    await ours(id, say("You do.", { to: domain.id }), ist("10-06", "14:00:00"));
    assert.deepEqual(await opened(id, ist("10-06", "14:01:00")), ["Can it be blue?"]);
    assert.equal((await item(id, ist("10-06", "14:01:00")))?.line, "Can it be blue?");
    assert.match((await mailed(ist("10-06", "14:00:11")))[0]?.text ?? "", /Who owns the domain\?/);

    // the older one's answer quotes the older one, and can be taken back
    const answer = await ours(id, say("Yes.", { to: blue.id, about: "Design" }), ist("10-06", "15:00:00"));
    assert.deepEqual([await opened(id, ist("10-06", "15:00:01")), await opened(id, ist("10-06", "15:00:05"), "client")], [[], ["Can it be blue?"]], "she can't see it yet");
    assert.ok(answer.undo && answer.undo.kind === "reply");
    await h.run(undoPress({ projectId: id, undo: answer.undo, by: aryan, now: ist("10-06", "15:00:05") }));
    assert.deepEqual(await opened(id, ist("10-06", "15:00:06")), ["Can it be blue?"]);
    await ours(id, say("Yes, and we have.", { to: blue.id, about: "Design" }), ist("10-06", "16:00:00"));
    assert.match((await mailed(ist("10-06", "16:00:11")))[0]?.text ?? "", /Can it be blue\?/);
    assert.deepEqual([await item(id, ist("10-06", "16:01:00")), (await p(id)).ball], [undefined, "us"], "answered, and the work is still ours");

    // a reply from the Inbox names nothing, and answers everything before it
    await theirs(who, say("One"), ist("10-07"));
    await theirs(who, say("Two"), ist("10-07", "12:01:00"));
    await h.run(replyToClient({ projectId: id, body: "Both, yes.", after: (await read(id, ist("10-07", "12:02:00"))).lastReply, by: mayank, now: ist("10-07", "12:02:00") }));
    assert.deepEqual(await opened(id, ist("10-07", "12:03:00")), []);
    // and someone who hadn't seen it is told so
    assert.equal(await failure(pressCrew({ projectId: id, act: say("Hello"), seen: { rev: 0, lastReply: null }, by: aryan, now: ist("10-07", "12:04:00") })), "StaleEdit");
  });

  test("a question about the proposal before she signs, from the page with the contract on it", async () => {
    const who = { ...(await signed(false)) };
    await theirs(who, say("Is hosting in this?", { about: "Contract, Booking" }), ist("10-03"));
    const [row] = await db.select().from(message).where(eq(message.projectId, who.projectId));
    assert.deepEqual([row?.kind, row?.anchor], ["question", "Booking"]);
    assert.equal((await read(who.projectId, ist("10-03", "13:00:00"))).open[0]?.about, "Contract, Booking");
    assert.equal(await failure(pressClient({ ...who, email: "someone@else.test", act: say("Hi"), seen: { rev: 0, lastReply: null }, now: ist("10-03") })), "EditRefused");
  });

  test("files go up first, with one message each, and only the project's people open them", async () => {
    const who = await signed();
    const other = await signed();
    const { projectId: id, email } = who;
    const now = ist("10-08");
    const file = (name: string, type = "image/png", bytes = PNG) => ({ name, type, bytes, seconds: null, peaks: null });
    const keep = (from: Parameters<typeof keepFile>[0]["from"], f = file("pool.png"), projectId = id, at = now) => h.run(keepFile({ projectId, from, file: f, now: at }));
    const hers = { kind: "client" as const, email };
    const photo = await keep(hers);
    const page = await keep(hers, file("evil.html", "text/html", new TextEncoder().encode("<script>")));
    const mine = await keep({ kind: "crew", by: aryan });
    assert.deepEqual([(await h.run(loadFile(photo.id)))?.kind, (await h.run(loadFile(page.id)))?.type], ["image", "application/octet-stream"]);
    assert.equal(await failure(keepFile({ projectId: id, from: { kind: "client", email: other.email }, file: file("x.png"), now })), "EditRefused", "not on someone else's project");
    assert.equal(await failure(keepFile({ projectId: id, from: hers, file: file("big.zip", "application/zip", new Uint8Array(4_000_001)), now })), "EditRefused", "nor over 4 MB");
    assert.equal(await failure(pressClient({ ...who, act: say("", { pieces: [{ id: mine.id, name: "", kind: "file" }] }), seen: await seen(id, now), now })), "EditRefused", "nor one of ours");

    await theirs(who, say("", { pieces: [{ id: photo.id, name: "", kind: "image" }], broken: true }), now);
    assert.equal(await failure(pressClient({ ...who, act: say("Again", { pieces: [{ id: photo.id, name: "", kind: "image" }] }), seen: await seen(id, now), now })), "EditRefused", "one file, one message");
    const desk = await read(id, ist("10-08", "12:01:00"));
    assert.deepEqual([desk.problems.map((x) => `${x.title}, ${x.state}`), desk.open[0]?.pieces.map((x) => x.src)], [["Sent a photo, open"], [`/files/${photo.id}`]]);
    assert.equal((await item(id, ist("10-08", "12:01:00")))?.line, "Sent a photo");
    assert.deepEqual([await h.run(mayOpen(id, email)), await h.run(mayOpen(id, other.email))], [true, false]);

    // mended: it answers her, and comes back while it can be undone
    const broken = desk.open[0]!.id;
    const mended = await ours(id, { kind: "fixed", problem: broken }, ist("10-08", "13:00:00"));
    assert.deepEqual([(await opened(id, ist("10-08", "13:00:01"))).length, (await read(id, ist("10-08", "13:00:05"), "client")).problems[0]?.state, (await read(id, ist("10-08", "13:00:11"), "client")).problems[0]?.state], [0, "open", "fixed"]);
    assert.ok(mended.undo?.kind === "fixed");
    await h.run(undoPress({ projectId: id, undo: mended.undo, by: aryan, now: ist("10-08", "13:00:05") }));
    assert.equal((await opened(id, ist("10-08", "13:00:06"))).length, 1);

    // a reply with only a file, whose undo leaves the file to send again
    const sent = await ours(id, say("", { to: broken, pieces: [{ id: mine.id, name: "", kind: "image" }] }), ist("10-08", "14:00:00"));
    assert.ok(sent.undo?.kind === "reply");
    await h.run(undoPress({ projectId: id, undo: sent.undo, by: aryan, now: ist("10-08", "14:00:04") }));
    await ours(id, say("", { to: broken, pieces: [{ id: mine.id, name: "", kind: "image" }] }), ist("10-08", "14:01:00"));
    assert.match((await mailed(ist("10-08", "14:01:11"))).at(-1)?.text ?? "", /Sent a photo with this message\./);

    // what is never sent goes after a day
    await dropUnsent(db, ist("10-09", "13:00:00"));
    assert.deepEqual((await db.select({ id: attachment.id }).from(attachment).where(eq(attachment.projectId, id))).map((a) => a.id).sort(), [photo.id, mine.id].sort());
  });

  test("she says the site is down: whoever leads it is emailed at once, it stays ours until it is mended, and she says if it is", async () => {
    const who = await signed();
    const { projectId: id } = who;
    // a Friday: the weekend doesn't count when nobody can use the site, and does for anything less
    const friday = ist("10-09");
    await theirs(who, say("A typo on the home page.", { broken: true }), ist("10-09", "11:00:00"));
    await theirs(who, say("The site won't open.", { broken: true, blocking: true }), friday);
    const told = await mailed(ist("10-09", "12:00:01"));
    assert.deepEqual(told.map((e) => [e.to, e.subject]), [[["aryan@blank.test"], `${(await p(id)).name}: something is broken`], [["aryan@blank.test"], `${(await p(id)).name}: nobody can use the site`]]);
    assert.match(told[0]!.text, /Monday evening/);
    assert.match(told[1]!.text, /Saturday evening/);
    const down = await item(id, ist("10-09", "12:01:00"));
    assert.deepEqual([down?.line, down && groupOf(down), down?.broken?.blocking, down?.replyByIso], ["The site won't open.", "broken", true, ist("10-10", "19:00:00").toISOString()]);
    assert.deepEqual((await read(id, friday, "client")).problems.map((x) => [x.title, x.byIso]), [["The site won't open.", "2026-10-10"], ["A typo on the home page.", "2026-10-12"]]);

    // "on it" answers her, and it is still broken
    await ours(id, say("On it.", { to: (await read(id, friday)).problems[0]!.id }), ist("10-09", "12:10:00"));
    const still = await item(id, ist("10-09", "12:11:00"));
    assert.deepEqual([still?.broken?.blocking, still?.replyByIso], [true, null]);
    await mailed(ist("10-09", "12:10:11"));

    // mended, with what we changed: her email goes once it can't be undone, and it is her turn
    const [site, typo] = (await read(id, ist("10-09", "12:12:00"))).problems;
    assert.ok(site && typo);
    const fixed = await ours(id, { kind: "fixed", problem: site.id, note: "The server had run out of space." }, ist("10-09", "13:00:00"));
    assert.ok(fixed.undo?.kind === "fixed");
    await h.run(undoPress({ projectId: id, undo: fixed.undo, by: aryan, now: ist("10-09", "13:00:04") }));
    assert.deepEqual(await mailed(ist("10-09", "13:00:30")), [], "taken back, so nothing goes");
    await ours(id, { kind: "fixed", problem: site.id, note: "The server had run out of space." }, ist("10-09", "13:01:00"));
    const [mail] = await mailed(ist("10-09", "13:01:11"));
    assert.deepEqual([mail?.to, mail?.subject], [[who.email], "Fixed: The site won't open."]);
    assert.match(mail?.text ?? "", /run out of space/);
    const checks = async (now: Date) => (await turnsOf(id, now)).filter((t) => t.kind === "check").map((t) => (t.kind === "check" ? t.problem.title : ""));
    assert.deepEqual([await checks(ist("10-09", "13:02:00")), await checks(ist("10-16", "13:02:00"))], [["The site won't open."], []], "asked for a week");
    assert.equal((await item(id, ist("10-09", "13:02:00")))?.line, "A typo on the home page.");

    // it isn't: a new one of hers, about the first, which is closed
    await theirs(who, say("Still down on my phone.", { again: site.id, blocking: true }), ist("10-09", "14:00:00"));
    assert.deepEqual([await checks(ist("10-09", "14:01:00")), (await item(id, ist("10-09", "14:01:00")))?.line, (await mailed(ist("10-09", "14:00:01"))).length], [[], "Still down on my phone.", 1]);
    const [again] = (await read(id, ist("10-09", "14:01:00"))).problems;
    await ours(id, { kind: "fixed", problem: again!.id }, ist("10-09", "15:00:00"));
    await ours(id, { kind: "fixed", problem: typo.id }, ist("10-09", "15:00:20"));
    await mailed(ist("10-09", "15:01:00"));
    await theirs(who, { kind: "works", problem: again!.id }, ist("10-09", "16:00:00"));
    assert.deepEqual([await checks(ist("10-09", "16:01:00")), await item(id, ist("10-09", "16:01:00"))], [["A typo on the home page."], undefined]);
    assert.equal(await failure(pressClient({ projectId: id, email: "someone@else.test", act: { kind: "works", problem: typo.id }, seen: await seen(id, friday), now: ist("10-09", "16:02:00") })), "EditRefused");
  });

  test("after it is closed she can still say what is broken, when it went live, and not when it never did", async () => {
    const who = await signed();
    const { projectId: id } = who;
    const close = async (now: Date) => h.run(editProject({ projectId: id, rev: (await p(id)).rev, change: { kind: "close" }, by: aryan, now }));
    await theirs(who, say("An old question"), ist("11-01"));
    await close(ist("11-20"));
    await mailed(ist("12-19"));
    const down = () => pressClient({ ...who, act: say("It's blank.", { broken: true }), seen: { rev: 0, lastReply: null }, now: ist("12-20") });
    assert.equal(await failure(down()), "EditRefused");
    await db.update(project).set({ launchedOn: "2026-11-16" }).where(eq(project.id, id));
    assert.equal(await item(id, ist("12-20", "11:00:00")), undefined, "what was left open when it closed stays closed");
    await h.run(down());
    assert.deepEqual([(await item(id, ist("12-20", "12:01:00")))?.line, (await mailed(ist("12-20", "12:00:01"))).length, Boolean((await p(id)).closedAt)], ["It's blank.", 1, true]);
    const [blank] = (await read(id, ist("12-20", "12:02:00"))).problems;
    await ours(id, { kind: "fixed", problem: blank!.id }, ist("12-20", "13:00:00"));
    assert.deepEqual([(await mailed(ist("12-20", "13:00:11")))[0]?.subject, await item(id, ist("12-20", "13:01:00"))], ["Fixed: It's blank.", undefined]);
  });

  test("the days each of us has: she sees them and none of the moving about", async () => {
    const who = await signed();
    const { projectId: id } = who;
    const plan = (over = {}) => ({ kind: "plan" as const, task: { id: "new", who: "mayank", title: "Booking screens", startIso: "2026-10-12", endIso: "2026-10-14", kind: "work" as const, ...over } });
    const made = await ours(id, plan(), ist("10-09"));
    const mine = async (now: Date, as: "crew" | "client" = "crew") => (await read(id, now, as)).tasks.filter((t) => t.kind === "work").map((t) => `${t.title} ${t.startIso.slice(5)} ${t.endIso.slice(5)}`);
    assert.deepEqual([await mine(ist("10-09", "12:00:05")), await mine(ist("10-09", "12:00:05"), "client"), await mine(ist("10-09", "12:00:11"), "client")], [["Booking screens 10-12 10-14"], [], ["Booking screens 10-12 10-14"]]);
    const task = (await read(id, ist("10-09", "12:01:00"))).tasks.find((t) => t.kind === "work")!.id;

    // dragged twice in a row is one line of the history; she reads none of them
    await ours(id, { kind: "move", task, days: 1 }, ist("10-09", "12:02:00"));
    const moved = await ours(id, { kind: "move", task, days: 2 }, ist("10-09", "12:03:00"));
    const lines = (await db.select().from(activity).where(eq(activity.projectId, id))).map((a) => a.text);
    assert.deepEqual(lines.filter((l) => l.includes("moved")), ["Aryan moved Booking screens to 17 Oct"]);
    assert.ok(!(await read(id, ist("10-09", "13:00:00"), "client")).history.some((c) => /Booking screens/.test(c.text)));
    assert.deepEqual(moved.undo, { kind: "act", act: { kind: "move", task, days: -2 } });

    // running past the agreed launch is said, and moves nothing
    assert.equal((await read(id, ist("10-09", "13:00:00"))).liveIso, "2026-11-14");
    await ours(id, plan({ id: task, endIso: "2026-11-20" }), ist("10-09", "14:00:00"));
    const late = await read(id, ist("10-09", "14:01:00"));
    assert.deepEqual([late.late.map((t) => t.title), late.liveIso], [["Booking screens"], "2026-11-14"]);

    // taken off, and put back
    const off = await ours(id, { kind: "unplan", task }, ist("10-09", "15:00:00"));
    assert.deepEqual([await mine(ist("10-09", "15:00:05")), (await mine(ist("10-09", "15:00:05"), "client")).length], [[], 1]);
    assert.ok(off.undo?.kind === "act" && off.undo.act.kind === "plan");
    await ours(id, off.undo.act, ist("10-09", "15:00:06"));
    assert.deepEqual(await mine(ist("10-09", "15:01:00")), ["Booking screens 10-12 11-20"]);
    assert.ok(made.undo?.kind === "act" && made.undo.act.kind === "unplan" && made.undo.act.task === task);

    for (const wrong of [plan({ title: " " }), plan({ endIso: "2026-10-01" }), plan({ who: "nobody" }), plan({ startIso: "2026-02-31" })]) assert.equal(await failure(pressCrew({ projectId: id, act: wrong, seen: { rev: 0, lastReply: null }, by: aryan, now: ist("10-09") })), "EditRefused");
    assert.equal(await failure(pressClient({ ...who, act: { kind: "unplan", task }, seen: { rev: 0, lastReply: null }, now: ist("10-09") })), "EditRefused", "it isn't hers to change");
  });

  test("who is on it, whoever leads it first: the lead is the project's owner", async () => {
    const { projectId: id } = await signed();
    const was = (await read(id, ist("10-10"))).team;
    const set = await ours(id, { kind: "team", team: ["mayank", "aryan"] }, ist("10-10"));
    assert.deepEqual([(await read(id, ist("10-10", "13:00:00"))).team, (await p(id)).ownerId, set.undo], [["mayank", "aryan"], "mayank", { kind: "act", act: { kind: "team", team: was } }]);
    assert.ok((await db.select().from(activity).where(eq(activity.projectId, id))).some((a) => a.text === "Aryan gave it to Mayank"));
    await ours(id, { kind: "team", team: ["mayank"] }, ist("10-10", "14:00:00"));
    assert.deepEqual(await db.select().from(projectCrew).where(eq(projectCrew.projectId, id)), []);
    assert.ok(!(await read(id, ist("10-10", "15:00:00"), "client")).history.some((c) => /gave it|off the project/.test(c.text)));
    assert.equal(await failure(pressCrew({ projectId: id, act: { kind: "team", team: ["nobody"] }, seen: { rev: 0, lastReply: null }, by: aryan })), "EditRefused");
  });

  test("a change takes two yeses, and comes back to us when it isn't right", async () => {
    const who = await signed();
    const { projectId: id } = who;
    const sent = await h.run(saveChange({ projectId: id, of: null, messageId: null, fields: PAYMENT, send: true, by: aryan, now: ist("10-12") }));
    await mailed(ist("10-12", "12:00:11"));
    const strand = `change:${sent.id}`;
    assert.deepEqual([await turns(id, ist("10-12", "12:00:05")), await turns(id, ist("10-12", "12:01:00"))], [["need The timetable"], ["change Online payment", "need The timetable"]]);
    const [price] = (await read(id, ist("10-12", "12:01:00"), "client")).changes;
    assert.equal(await failure(pressClient({ ...who, act: { kind: "answer", change: String(sent.id), yes: true }, seen: await seen(id, ist("10-12"), "2026-01-01"), now: ist("10-13") })), "StaleEdit", "not to a date that isn't the one");
    await theirs(who, { kind: "answer", change: String(sent.id), yes: true }, ist("10-13"), price?.ends?.toIso);
    assert.equal((await read(id, ist("10-13", "13:00:00"))).strands.find((s) => s.id === strand)?.stage, "building");

    // ready, taken back, ready again, and she is emailed once
    const ready = await ours(id, { kind: "ready", strand }, ist("10-20"), mayank);
    assert.deepEqual(await turns(id, ist("10-20", "12:00:05")), ["need The timetable"]);
    assert.ok(ready.undo?.kind === "ready");
    await h.run(undoPress({ projectId: id, undo: ready.undo, by: mayank, now: ist("10-20", "12:00:05") }));
    assert.equal((await p(id)).ball, "us");
    await ours(id, { kind: "ready", strand }, ist("10-20", "13:00:00"), mayank);
    const mails = await mailed(ist("10-20", "13:00:11"));
    assert.deepEqual(mails.map((m) => [m.to, m.subject, m.reply_to]), [[[who.email], "Online payment is ready to try", "mayank@blank.test"]]);
    assert.deepEqual([(await turns(id, ist("10-20", "13:01:00")))[0], (await p(id)).ball], ["try Online payment", "client"]);

    // not right: ours again with her words in the Inbox, and right the second time
    await theirs(who, say("UPI fails.", { back: strand, about: PAYMENT.title }), ist("10-21"));
    const back = await read(id, ist("10-21", "13:00:00"));
    assert.deepEqual([back.strands.find((s) => s.id === strand)?.stage, back.open.map((o) => [o.text, o.about]), (await p(id)).ball], ["building", [["UPI fails.", PAYMENT.title]], "us"]);
    await ours(id, { kind: "ready", strand }, ist("10-22"), mayank);
    assert.deepEqual([await opened(id, ist("10-22", "12:01:00")), await item(id, ist("10-22", "12:01:00"))], [[], undefined], "trying it again is the answer");
    await theirs(who, { kind: "right", strand }, ist("10-23"));
    for (const as of ["crew", "client"] as const) {
      const d = await read(id, ist("10-23", "12:00:01"), as);
      assert.deepEqual([d.strands.find((s) => s.id === strand)?.stage, d.history[0]?.merges], ["in", strand], as);
    }
    assert.equal((await item(id, ist("10-23", "12:01:00")))?.line, "Meera said Online payment is right");
    assert.deepEqual((await mailed(ist("10-23", "12:02:00"))).map((m) => m.subject), [], "the second email had nothing left to ask");
  });

  test("a price answers the message it is for, and leaves the other question ours", async () => {
    const who = await signed();
    const { projectId: id } = who;
    await theirs(who, say("Can parents pay online?"), ist("10-06"));
    await theirs(who, say("Who owns the domain?"), ist("10-06", "12:05:00"));
    const [pay, domain] = await db.select().from(message).where(eq(message.projectId, id)).orderBy(message.id);
    assert.ok(pay && domain);
    const sent = await h.run(saveChange({ projectId: id, of: null, messageId: pay.id, fields: PAYMENT, send: true, by: aryan, now: ist("10-06", "13:00:00") }));
    assert.deepEqual([await opened(id, ist("10-06", "13:01:00")), (await p(id)).ball, (await item(id, ist("10-06", "13:01:00")))?.line], [["Who owns the domain?"], "us", "Who owns the domain?"]);
    await h.run(undoSendChange({ id: sent.id, rev: sent.rev, by: aryan, now: ist("10-06", "13:00:05") }));
    assert.equal((await opened(id, ist("10-06", "13:01:00"))).length, 2);
    // the domain answered first: then the price is the last thing open, and the move is hers
    await ours(id, say("You do.", { to: `m${domain.id}` }), ist("10-06", "14:00:00"));
    const [row] = await db.select({ rev: change.rev }).from(change).where(eq(change.id, sent.id));
    await h.run(saveChange({ projectId: id, of: { id: sent.id, rev: row!.rev }, messageId: pay.id, fields: PAYMENT, send: true, by: aryan, now: ist("10-06", "15:00:00") }));
    assert.deepEqual([await opened(id, ist("10-06", "15:01:00")), (await p(id)).ball], [[], "client"]);
  });

  test("asking her to try something leaves what she asked open, until it is answered or put down by hand", async () => {
    const who = await signed();
    const { projectId: id } = who;
    await theirs(who, say("The button does nothing.", { broken: true }), ist("10-15"));
    const broken = (await read(id, ist("10-15", "12:01:00"))).open[0]!.id;
    await ours(id, { kind: "ready", strand: "phase:design" }, ist("10-16"));
    assert.deepEqual([await opened(id, ist("10-16", "12:01:00")), (await p(id)).ball, (await turns(id, ist("10-16", "12:01:00")))[0]], [["The button does nothing."], "us", "try Design"]);
    // mended, and only her yes is left: her move, and ours again if that is taken back
    const mended = await ours(id, { kind: "fixed", problem: broken }, ist("10-16", "13:00:00"));
    assert.equal((await p(id)).ball, "client");
    assert.ok(mended.undo?.kind === "fixed");
    await h.run(undoPress({ projectId: id, undo: mended.undo, by: aryan, now: ist("10-16", "13:00:05") }));
    assert.deepEqual([(await opened(id, ist("10-16", "13:01:00"))).length, (await p(id)).ball], [1, "us"]);
    // B says it is dealt with, and it stays so when the move comes back to us
    await h.run(editProject({ projectId: id, rev: (await p(id)).rev, change: { kind: "ball", ball: "client" }, by: aryan, now: ist("10-16", "14:00:00") }));
    await theirs(who, { kind: "right", strand: "phase:design" }, ist("10-17"));
    assert.deepEqual([await opened(id, ist("10-17", "12:01:00")), (await p(id)).ball], [[], "us"]);
  });

  test("a phase is the same two presses, and something she owes us comes with its file", async () => {
    const who = await signed();
    const { projectId: id, email } = who;
    const { id: file } = await h.run(keepFile({ projectId: id, from: { kind: "client", email }, file: { name: "timetable.pdf", type: "application/pdf", bytes: new TextEncoder().encode("%PDF-1.4"), seconds: null, peaks: null }, now: ist("10-06") }));
    await theirs(who, { kind: "need", task: "timetable", pieces: [{ id: file }] }, ist("10-06"));
    const given = await read(id, ist("10-06", "13:00:00"));
    assert.deepEqual([given.given.has("timetable"), given.history[0]?.pieces?.map((x) => x.name), await turns(id, ist("10-06", "13:00:00"))], [true, ["timetable.pdf"], []]);
    const asked = await ours(id, { kind: "ready", strand: "phase:design" }, ist("10-16"));
    assert.equal(asked.undo?.kind, "work");
    assert.deepEqual(await turns(id, ist("10-16", "12:00:11")), ["try Design"]);
    await theirs(who, { kind: "right", strand: "phase:design" }, ist("10-17"));
    const d = await read(id, ist("10-17", "13:00:00"), "client");
    assert.deepEqual(d.strands.map((s) => `${s.title} ${s.stage}`), ["Design in", "Build building"]);
  });

  test("she says an invoice is paid: ours to look for, and no reminder until we have", async () => {
    const who = await signed();
    const { projectId: id } = who;
    const now = ist("10-03");
    const books = async () => h.run(loadProjectInvoices(id, now));
    let b = await books();
    assert.ok(b);
    await h.run(saveBusiness({ rev: b.business.rev, details: { ...b.business.details, legalName: "Blank Test", address: "1 Example Road", email: "money@blank.test", accountName: "Blank Test", account: "000000000000", ifsc: "TEST0000000", bank: "Test Bank" }, nextSeq: 1, by: aryan, now }));
    await h.run(saveBilling({ projectId: id, rev: b.billing.rev, details: { ...noBilling, name: "Tidepool Pvt. Ltd.", address: "3 Example Lane, Kochi", email: "accounts@tidepool.test", tdsPct: 0 }, by: aryan, now }));
    b = await books();
    const draft = b?.invoices[0];
    assert.ok(b && draft);
    await h.run(issueInvoice({ invoiceId: draft.id, seen: { rev: draft.rev, businessRev: b.business.rev, billingRev: b.billing.rev, number: b.next.invoice }, by: aryan, now }));
    await mailed(ist("10-03", "12:00:11"));
    const invoice = async () => (await readInvoices(db, "2026-10-20", id)).find((i) => i.id === draft.id)!;
    assert.deepEqual(await turns(id, ist("10-03", "13:00:00")), ["pay " + draft.title, "need The timetable"]);
    const chase = async () => {
      const i = await invoice();
      return reminderDue(i, addDays(i.dueIso ?? "", 3), now);
    };
    assert.equal(await chase(), 3, "overdue, so it would be chased");

    await theirs(who, { kind: "paid", invoice: draft.id, reference: "UTR-42" }, ist("10-20"));
    await theirs(who, { kind: "paid", invoice: draft.id, reference: "twice" }, ist("10-20", "12:00:30"));
    assert.equal((await db.select().from(paymentClaim).where(eq(paymentClaim.invoiceId, draft.id))).length, 1);
    const desk = await read(id, ist("10-20", "13:00:00"));
    assert.deepEqual([[...desk.claims], await turns(id, ist("10-20", "13:00:00")), await chase()], [[[draft.id, "UTR-42"]], ["need The timetable"], null]);
    assert.match((await item(id, ist("10-20", "13:00:00")))?.line ?? "", /^Meera says INV-.* is paid$/);

    // it isn't here: hers to pay again, and she reads that we looked
    await ours(id, { kind: "unpaid", invoice: draft.id }, ist("10-21"));
    assert.ok((await turns(id, ist("10-21", "13:00:00"))).includes("pay " + draft.title));
    assert.ok((await read(id, ist("10-21", "13:00:00"), "client")).history.some((c) => c.text.endsWith("and it isn't here yet")));

    // she says it again, and recording the money is the answer
    await theirs(who, { kind: "paid", invoice: draft.id, reference: "UTR-43" }, ist("10-22"));
    const due = (await invoice()).totalPaise;
    await h.run(recordPayment({ invoiceId: draft.id, paid: { receivedPaise: due, tdsPaise: 0, receivedOn: "2026-10-22", method: "UPI", reference: "UTR-43" }, receipt: false, owedPaise: due, by: aryan, now: ist("10-22", "13:00:00") }));
    assert.deepEqual([(await invoice()).state, [...(await read(id, ist("10-22", "14:00:00"))).claims]], ["paid", []]);
  });

  test("reactions, the site's address, and what she is never shown", async () => {
    const who = await signed();
    const { projectId: id } = who;
    await ours(id, { kind: "link", url: "tidepool.example.com" }, ist("10-06"));
    assert.equal((await read(id, ist("10-06", "13:00:00"), "client")).site?.address, "https://tidepool.example.com/");
    assert.equal(await failure(pressCrew({ projectId: id, act: { kind: "link", url: "javascript:alert(1)" }, seen: { rev: 0, lastReply: null }, by: aryan })), "EditRefused");

    await theirs(who, say("Hello"), ist("10-06"));
    const line = (await read(id, ist("10-06", "13:00:00"))).history.find((c) => c.text === "Hello")!.id;
    await ours(id, { kind: "react", commit: line, emoji: "👍", on: true }, ist("10-06", "13:00:00"));
    await theirs(who, { kind: "react", commit: line, emoji: "👍", on: true }, ist("10-06", "13:00:00"));
    const felt = async () => (await read(id, ist("10-06", "14:00:00"), "client")).feelings.get(line);
    assert.deepEqual(await felt(), [{ emoji: "👍", who: ["aryan", "client"] }]);
    await ours(id, { kind: "react", commit: line, emoji: "👍", on: false }, ist("10-06", "13:30:00"));
    assert.deepEqual(await felt(), [{ emoji: "👍", who: ["client"] }]);
    const elsewhere = (await read((await signed()).projectId, ist("10-06"))).history[0]!.id;
    assert.equal(await failure(pressClient({ ...who, act: { kind: "react", commit: elsewhere, emoji: "👍", on: true }, seen: { rev: 0, lastReply: null } })), "EditRefused", "a line of another project");

    await h.run(addNote({ projectId: id, body: "She haggles.", by: aryan, now: ist("10-06", "15:00:00") }));
    const hers = JSON.stringify(await read(id, ist("10-07"), "client"));
    for (const secret of ["haggles", "@blank.test", "added it"]) assert.ok(!hers.includes(secret), secret);
    const unpriced = JSON.stringify(await read(id, ist("10-07"), "unpriced"));
    assert.ok(!unpriced.includes("₹"), "no amounts for crew without money");
    assert.deepEqual((await db.select().from(audit).where(and(eq(audit.projectId, id), eq(audit.action, "site address")))).length, 1);
  });

  test("a resource is ours: a link or a file is kept, named, taken off and put back, and she has a file only once it is sent", async () => {
    const who = await signed();
    const { projectId: id } = who;
    const at = ist("10-06");
    const kept = async (now = ist("10-06", "13:00:00")) => (await read(id, now)).resources;
    const link = { kind: "keep" as const, resource: crypto.randomUUID(), label: "Booking flow", url: "https://www.figma.com/design/x/Booking-flow" };
    const first = await ours(id, link, at);
    assert.ok(first.undo?.kind === "act" && first.undo.act.kind === "unkeep");
    assert.equal((await ours(id, link, at, mayank)).undo, null, "it is there already");
    const [r] = await kept();
    assert.deepEqual([r?.label, r?.url, r?.who, r?.whenIso], ["Booking flow", link.url, "aryan", "2026-10-06"]);
    await ours(id, { kind: "keep", resource: r!.id, label: "The designs" }, at);
    assert.equal((await kept())[0]?.label, "The designs");
    const off = await ours(id, { kind: "unkeep", resource: r!.id }, at);
    assert.equal((await kept()).length, 0);
    assert.ok(off.undo?.kind === "act" && off.undo.act.kind === "keep");
    await ours(id, off.undo.act, at);
    assert.deepEqual((await kept()).map((x) => [x.label, x.url]), [["The designs", link.url]]);

    const file = await h.run(keepFile({ projectId: id, from: { kind: "crew", by: mayank }, file: { name: "Prices.png", type: "image/png", bytes: PNG, seconds: null, peaks: null }, now: at }));
    const loose = await h.run(keepFile({ projectId: id, from: { kind: "crew", by: mayank }, file: { name: "Never sent.png", type: "image/png", bytes: PNG, seconds: null, peaks: null }, now: at }));
    await ours(id, { kind: "keep", resource: crypto.randomUUID(), label: "Prices", piece: { id: file.id } }, at, mayank);
    await dropUnsent(db, ist("10-20"));
    assert.ok(await h.run(loadFile(file.id)), "kept as a resource, it stays");
    assert.equal(await h.run(loadFile(loose.id)), null);

    const hers = JSON.stringify(await read(id, ist("10-07"), "client"));
    for (const secret of ["The designs", "figma", "Prices", file.id]) assert.ok(!hers.includes(secret), secret);
    // aryan sends on what mayank kept
    await ours(id, say("These are the prices.", { pieces: [{ id: file.id, name: "", kind: "image" }] }), ist("10-07"));
    assert.equal((await kept(ist("10-07", "13:00:00"))).find((x) => x.label === "Prices")?.sent, true);
    assert.ok(JSON.stringify(await read(id, ist("10-07", "13:00:00"), "client")).includes(file.id));

    const refusedKeep = (act: Press["act"]) => failure(pressCrew({ projectId: id, act, seen: { rev: 0, lastReply: null }, by: aryan }));
    const photo = await h.run(keepFile({ projectId: id, from: { kind: "client", email: who.email }, file: { name: "Hers.png", type: "image/png", bytes: PNG, seconds: null, peaks: null }, now: at }));
    for (const act of [{ url: "javascript:alert(1)" }, { url: "http://example.com" }, {}, { piece: { id: photo.id } }, { piece: { id: crypto.randomUUID() } }]) assert.equal(await refusedKeep({ kind: "keep", resource: "new", label: "No", ...act }), "EditRefused");
    assert.equal(await failure(pressClient({ ...who, act: link, seen: { rev: 0, lastReply: null } })), "EditRefused", "not hers to keep");
  });

  test("a line about a paper says which: the version that was sent and signed", async () => {
    const { projectId: id } = await signed();
    for (const as of ["crew", "client"] as const) {
      const shows = (await read(id, ist("10-06"), as)).history.flatMap((c) => (c.shows ? [c.shows] : []));
      assert.deepEqual(shows, [{ kind: "version", version: 1 }, { kind: "version", version: 1 }], as);
    }
  });

  test("work is done when one of us says so, she sees it once it can't be undone, and not who was late", async () => {
    const who = await signed();
    const { projectId: id } = who;
    const planned = await ours(id, { kind: "plan", task: { id: "new", who: "mayank", title: "Lane times", startIso: "2026-10-05", endIso: "2026-10-06" } }, ist("10-05"));
    assert.ok(planned.undo?.kind === "act" && planned.undo.act.kind === "unplan");
    const key = planned.undo.act.task;
    const task = async (now: Date, as: "crew" | "client" = "crew") => (await read(id, now, as)).tasks.find((t) => t.id === key);
    assert.equal((await task(ist("10-08")))?.doneIso, undefined, "a day that has passed isn't done");
    const done = await ours(id, { kind: "done", task: key, on: true }, ist("10-08"), mayank);
    assert.equal((await task(ist("10-08", "12:00:01")))?.doneIso, "2026-10-08");
    assert.equal((await task(ist("10-08", "12:00:05"), "client"))?.doneIso, undefined, "it can still be undone");
    assert.equal((await task(ist("10-08", "12:01:00"), "client"))?.doneIso, "2026-10-08");
    assert.equal((await ours(id, { kind: "done", task: key, on: true }, ist("10-08", "12:02:00"))).undo, null);
    assert.ok(!JSON.stringify((await read(id, ist("10-09"), "client")).history).includes("finished"));
    assert.ok(done.undo?.kind === "act" && done.undo.act.kind === "done");
    await ours(id, done.undo.act, ist("10-08", "13:00:00"));
    assert.equal((await task(ist("10-09")))?.doneIso, undefined);
    assert.equal(await failure(pressClient({ ...who, act: { kind: "done", task: key, on: true }, seen: { rev: 0, lastReply: null } })), "EditRefused");
  });

  test("one of us sees their own unfinished work on every open project, and nothing that hasn't started", async () => {
    const [one, two] = [await signed(), await signed()];
    const plan = (id: string, title: string, startIso: string, endIso: string, who = "hitendra") => ours(id, { kind: "plan", task: { id: "new", who, title, startIso, endIso } }, ist("10-05"));
    await plan(one.projectId, "Later", "2026-10-09", "2026-10-09");
    await plan(one.projectId, "Today", "2026-10-07", "2026-10-08");
    await plan(two.projectId, "Late", "2026-10-05", "2026-10-06");
    await plan(two.projectId, "Mayank's", "2026-10-05", "2026-10-06", "mayank");
    const mine = async () => (await h.run(loadMyWork("hitendra", ist("10-08")))).map((w) => [w.title, w.projectId]);
    assert.deepEqual(await mine(), [["Late", two.projectId], ["Today", one.projectId]]);
    const late = (await h.run(loadMyWork("hitendra", ist("10-08"))))[0]!;
    await ours(two.projectId, { kind: "done", task: late.id, on: true }, ist("10-08"));
    assert.deepEqual(await mine(), [["Today", one.projectId]]);
    await h.run(editProject({ projectId: one.projectId, rev: (await p(one.projectId)).rev, change: { kind: "pause" }, by: aryan, now: ist("10-08") }));
    assert.deepEqual(await mine(), [], "paused, it waits");
  });

  test("an update is news on both sides: what moved, or what it says first, and it can be taken back", async () => {
    const who = await signed();
    const { projectId: id } = who;
    const post = (body: string, more: object, now: Date) => ours(id, { kind: "update", phaseId: "design", phase: "Design", health: "ontrack", body, movedTo: null, ...more }, now);
    await post("**Every screen** is drawn.\nNext is the timetable.", {}, ist("10-07"));
    const line = async (now: Date, as: "crew" | "client" = "client") => (await read(id, now, as)).history.find((c) => c.health);
    const first = await line(ist("10-07", "12:01:00"));
    assert.deepEqual([first?.text, first?.health, first?.moment], ["Every screen is drawn.", "ontrack", true]);
    assert.match(first?.detail ?? "", /Next is the timetable/);
    const late = await post("The pool's plans came late.", { health: "late", movedTo: "2026-10-20" }, ist("10-08"));
    assert.deepEqual((await read(id, ist("10-08", "12:00:05"), "client")).update?.health, "ontrack", "she doesn't have it while it can be undone");
    const now = await read(id, ist("10-08", "12:01:00"), "client");
    assert.deepEqual([now.update?.health, now.update?.movedTo, now.update?.who, now.history[0]?.text], ["late", "2026-10-20", "aryan", "Design now ends 20 Oct"]);
    assert.ok(late.undo?.kind === "work");
    await h.run(undoPress({ projectId: id, undo: late.undo, by: aryan, now: ist("10-08", "12:00:06") }));
    assert.equal((await read(id, ist("10-08", "12:02:00"), "client")).update?.health, "ontrack");
    assert.equal(await failure(pressClient({ ...who, act: { kind: "update", phaseId: "design", phase: "Design", health: "ontrack", body: "Hers", movedTo: null }, seen: { rev: 0, lastReply: null } })), "EditRefused");
  });

  test("a document is ours: it saves over its last rev, keeps its pictures, and she never has a word of it", async () => {
    const { projectId: id } = await signed();
    const at = ist("10-06");
    const { id: doc } = await h.run(createDoc({ projectId: id, title: "How lanes work", body: "", by: aryan, now: at }));
    const picture = await h.run(keepFile({ projectId: id, from: { kind: "crew", by: aryan }, file: { name: "Lanes.png", type: "image/png", bytes: PNG, seconds: null, peaks: null }, now: at }));
    const body = `Six lanes, at \u20b9500 an hour.\n\n![Lanes.png](/files/${picture.id})`;
    const { rev } = await h.run(saveDoc({ id: doc, rev: 0, title: "How lanes work", body, by: aryan, now: at }));
    assert.equal(await failure(saveDoc({ id: doc, rev: 0, title: "Mine", body: "", by: mayank, now: at })), "StaleEdit");
    assert.equal(await failure(saveDoc({ id: doc, rev, title: "How lanes work", body: "Six lanes.", priced: false, by: mayank, now: at })), "EditRefused", "the price would be lost");
    await dropUnsent(db, ist("10-20"));
    assert.ok(await h.run(loadFile(picture.id)));
    assert.equal((await h.run(loadDoc(id, doc)))?.body, body);
    assert.equal(await h.run(loadDoc((await signed()).projectId, doc)), null, "not another project's");

    const [r] = (await read(id, ist("10-07"))).resources;
    assert.deepEqual([r?.label, r?.doc?.id, r?.who], ["How lanes work", doc, "aryan"]);
    assert.ok(!JSON.stringify(await read(id, ist("10-07"), "client")).includes("lanes work"));
    await h.run(setDocRemoved({ id: doc, removed: true, by: aryan, now: at }));
    assert.equal(await h.run(loadDoc(id, doc)), null);
    assert.equal(await failure(saveDoc({ id: doc, rev, title: "x", body: "", by: aryan, now: at })), "EditRefused");
    await h.run(setDocRemoved({ id: doc, removed: false, by: aryan, now: at }));
    assert.equal((await read(id, ist("10-07"))).resources.length, 1);
  });
});
