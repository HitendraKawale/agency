// The Inbox on a real Postgres: replying to a request, taking the reply back, a reply whose email fails, crew
// notes, spam, a request added by hand and editing a client's contact. Run: `pnpm test:db` (needs Docker).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { Effect } from "effect";
import { whoIs } from "@/lib/auth/auth";
import type { Database, Db } from "@/lib/db/db";
import { loadPipeline } from "@/lib/db/pipeline";
import { loadPortalProject } from "@/lib/db/portal";
import { activity, audit, client, crew, message, project, request } from "@/lib/db/schema";
import { loadInbox } from "@/lib/inbox/load";
import { addNote, replyToClient, retryReply, setSpam, undoReply } from "@/lib/inbox/write";
import type { Mailer } from "@/lib/jobs/mail";
import { drain } from "@/lib/jobs/outbox";
import { handlers, tick } from "@/lib/jobs/tick";
import { buildInbox } from "@/lib/platform/inbox";
import { editContact, type Contact } from "@/lib/projects/contact";
import { editProject, type Editor } from "@/lib/projects/edit";
import { addRequest, type NewRequest } from "@/lib/requests/add";
import { saveRequest } from "@/lib/requests/save";
import { startHarness } from "./harness";

const aryan: Editor = { id: "aryan", name: "Aryan", initials: "AK" };
const mayank: Editor = { id: "mayank", name: "Mayank", initials: "MK" };
const T0 = new Date("2026-12-06T04:00:00Z");
/** T0 plus `s` seconds */
const at = (s: number) => new Date(T0.getTime() + s * 1000);

describe("the Inbox on Postgres", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let db: Database;
  let visits = 0;

  const ask = (name: string, email: string, company: string, details: string) =>
    h.run(saveRequest(`visit-inbox-${String(++visits).padStart(4, "0")}`, { name, email, company, details }, { origin: "", country: "IN", lines: {} }, { at: T0 }));
  const inbox = (now = at(60)) => h.run(loadInbox(now));
  const item = async (id: number, now?: Date) => (await inbox(now)).items.find((i) => i.stored?.requestId === id);
  /** what `me` sees under Mine, by group */
  const mine = async (me: string) => buildInbox((await inbox()).items, "mine", me).map((g) => [g.id, g.items.map((i) => i.title)]);
  const projectOf = async (id: string) => (await db.select().from(project).where(eq(project.id, id)))[0];
  /** only the reply jobs: the digest has its own tests */
  const send = (now: Date) => h.run(drain({ reply: handlers.reply }, { now: () => now }));
  /** "ok", or the tag of the error it failed with */
  const failure = <A, E extends { _tag: string }>(e: Effect.Effect<A, E, Db | Mailer>) =>
    h.run(e.pipe(Effect.as("ok"), Effect.catch((x: E) => Effect.succeed(x._tag))));

  before(async () => {
    h = await startHarness();
    db = await h.db();
    await db.update(crew).set({ email: "aryan@blank.test" }).where(eq(crew.id, "aryan"));
    await db.update(crew).set({ email: "mayank@blank.test" }).where(eq(crew.id, "mayank"));
  });
  after(async () => {
    await h?.stop();
  });

  test("a new request is in everyone's Inbox under Nobody has it, and under New requests for whoever takes it", async () => {
    const r = await ask("Meera Iyer", "meera@saanvi.in", "Saanvi Textiles", "A B2B portal for our wholesale buyers");
    assert.deepEqual(await mine("aryan"), [["unclaimed", ["Saanvi Textiles"]]]);
    const it = await item(r.id);
    await h.run(editProject({ projectId: r.projectId, rev: it?.stored?.rev ?? -1, change: { kind: "owner", ownerId: "aryan" }, by: aryan }));
    assert.deepEqual(await mine("aryan"), [["request", ["Saanvi Textiles"]]]);
    assert.deepEqual(await mine("mayank"), []);
  });

  test("a reply answers it, takes it, waits on the client and is emailed after 10 seconds, once", async () => {
    const r = await ask("Ravi Menon", "ravi@tidal.in", "Tidal", "A booking site");
    const { messageId } = await h.run(replyToClient({ projectId: r.projectId, body: "  Happy to help.\nCan we call at 4?  ", after: null, by: mayank, now: at(10) }));
    const p = await projectOf(r.projectId);
    assert.deepEqual([p?.ownerId, p?.ball], ["mayank", "client"]);
    assert.equal((await item(r.id))?.answered, true);
    assert.ok(!(await mine("mayank")).some(([, titles]) => titles?.includes("Tidal")));

    assert.equal((await send(at(15))).done, 0, "still inside the undo window");
    assert.equal((await send(at(21))).done, 1);
    assert.equal((await send(at(300))).done, 0);
    const mail = h.sent.at(-1);
    assert.equal(mail?.from, "Mayank at Blank <requests@blankinterfaces.com>");
    assert.deepEqual(mail?.to, ["ravi@tidal.in"]);
    assert.equal(mail?.reply_to, "mayank@blank.test");
    assert.equal(mail?.idempotencyKey, `reply:${messageId}`);
    assert.match(mail?.text ?? "", /\nHappy to help\.\nCan we call at 4\?\n/);
    assert.match(mail?.text ?? "", /A booking site/);
    // a day later it is out of the list altogether
    assert.equal(await item(r.id, at(2 * 86_400)), undefined);
  });

  test("two people answering at once: the second is told who got there first", async () => {
    const r = await ask("Tara Bose", "tara@relay.in", "Relay", "An app");
    const both = await Promise.all(
      [aryan, mayank].map((by) => failure(replyToClient({ projectId: r.projectId, body: "Hello", after: null, by, now: at(10) }))),
    );
    assert.deepEqual(both.sort(), ["StaleEdit", "ok"]);
    assert.equal((await db.select().from(message).where(eq(message.projectId, r.projectId))).length, 1);
  });

  test("undo stops the email and puts the project back; after it has gone there is no undo", async () => {
    const r = await ask("Imran Khan", "imran@moneybee.in", "Moneybee", "Invoices");
    const { messageId } = await h.run(replyToClient({ projectId: r.projectId, body: "Too soon", after: null, by: aryan, now: at(10) }));
    assert.equal(await failure(undoReply({ messageId, by: mayank })), "EditRefused", "only its writer can take it back");
    const undone = await h.run(undoReply({ messageId, by: aryan, now: at(14) }));
    assert.equal(undone.body, "Too soon");
    const p = await projectOf(r.projectId);
    assert.deepEqual([p?.ownerId, p?.ball], [null, "us"]);
    const sent = h.sent.length;
    await send(at(600));
    assert.ok(!h.sent.slice(sent).some((m) => /Too soon/.test(m.text)));
    assert.equal((await item(r.id))?.answered, false);
    assert.ok(!(await db.select().from(activity).where(eq(activity.projectId, r.projectId))).some((a) => /replied/.test(a.text)));

    const again = await h.run(replyToClient({ projectId: r.projectId, body: "Now then", after: null, by: aryan, now: at(700) }));
    assert.equal((await send(at(711))).done, 1);
    assert.equal(await failure(undoReply({ messageId: again.messageId, by: aryan, now: at(712) })), "EditRefused");
  });

  test("undo leaves alone what someone changed after the reply, and the request still needs an answer", async () => {
    const r = await ask("Nila Rao", "nila@loom.in", "Loom", "A shop");
    const { messageId } = await h.run(replyToClient({ projectId: r.projectId, body: "Hi", after: null, by: aryan, now: at(10) }));
    const p = await projectOf(r.projectId);
    await h.run(editProject({ projectId: r.projectId, rev: p?.rev ?? -1, change: { kind: "owner", ownerId: "mayank" }, by: mayank }));
    await h.run(undoReply({ messageId, by: aryan, now: at(15) }));
    const now = await projectOf(r.projectId);
    assert.deepEqual([now?.ownerId, now?.ball], ["mayank", "us"]);
    assert.ok((await mine("mayank")).some(([, titles]) => titles?.includes("Loom")));
  });

  test("undoing a reply after another has gone out leaves the project waiting on the client", async () => {
    const r = await ask("Omar Ali", "omar@fable.in", "Fable", "A site");
    const first = await h.run(replyToClient({ projectId: r.projectId, body: "Hello", after: null, by: aryan, now: at(10) }));
    await h.run(replyToClient({ projectId: r.projectId, body: "One more thing", after: first.messageId, by: mayank, now: at(13) }));
    await h.run(undoReply({ messageId: first.messageId, by: aryan, now: at(15) }));
    const now = await projectOf(r.projectId);
    assert.deepEqual([now?.ownerId, now?.ball], ["aryan", "client"]);
  });

  test("replies taken back in any order leave the project as it was before the first of them", async () => {
    const hitendra: Editor = { id: "hitendra", name: "Hitendra", initials: "HK" };
    await db.update(crew).set({ email: "hitendra@blank.test" }).where(eq(crew.id, "hitendra"));
    const people = [aryan, mayank, hitendra];
    for (const order of [[0, 1], [1, 0], [0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
      const n = order.join("");
      const r = await ask("Dev Rao", `dev${n}@north.in`, `North ${n}`, "A site");
      const sent: { messageId: number; by: Editor }[] = [];
      for (const by of people.slice(0, order.length)) {
        const { messageId } = await h.run(replyToClient({ projectId: r.projectId, body: "Hello", after: sent.at(-1)?.messageId ?? null, by, now: at(10 + sent.length) }));
        sent.push({ messageId, by });
      }
      for (const [i, which] of order.entries()) {
        const reply = sent[which];
        assert.ok(reply);
        assert.equal((await projectOf(r.projectId))?.ball, "client", `${n}, one still stands`);
        await h.run(undoReply({ ...reply, now: at(14 + i) }));
      }
      const p = await projectOf(r.projectId);
      assert.deepEqual([p?.ownerId, p?.ball, p?.waitingSince, (await item(r.id))?.answered], [null, "us", null, false], n);
    }
  });

  test("what someone set between two replies isn't undone with the first", async () => {
    const r = await ask("Uma Das", "uma@reed.in", "Reed", "A site");
    const edit = async (change: { kind: "ball"; ball: "us" } | { kind: "owner"; ownerId: string }, s: number) =>
      h.run(editProject({ projectId: r.projectId, rev: (await projectOf(r.projectId))?.rev ?? -1, change, by: mayank, now: at(s) }));
    const first = await h.run(replyToClient({ projectId: r.projectId, body: "Hello", after: null, by: aryan, now: at(10) }));
    await edit({ kind: "owner", ownerId: "mayank" }, 11);
    const second = await h.run(replyToClient({ projectId: r.projectId, body: "And", after: first.messageId, by: mayank, now: at(12) }));
    await h.run(undoReply({ messageId: first.messageId, by: aryan, now: at(13) }));
    await h.run(undoReply({ messageId: second.messageId, by: mayank, now: at(14) }));
    const p = await projectOf(r.projectId);
    assert.deepEqual([p?.ownerId, p?.ball], ["mayank", "us"]);
  });

  test("a reply whose email is refused comes back as not sent, and goes to the corrected address on the next try", async () => {
    const r = await ask("Asha Pillai", "asha@typo", "Pillai Homes", "A site");
    const { messageId } = await h.run(replyToClient({ projectId: r.projectId, body: "Hello Asha", after: null, by: aryan, now: at(10) }));
    h.answers.push(422);
    assert.equal((await send(at(30))).dead, 1);
    const back = await item(r.id);
    assert.deepEqual([back?.unsent, back?.answered], [true, false]);
    assert.ok((await mine("aryan")).some(([group, titles]) => group === "reply" && titles?.includes("Pillai Homes")));

    await h.run(editContact({ projectId: r.projectId, from: { name: "Asha Pillai", role: "", email: "asha@typo" }, to: { name: "Asha Pillai", role: "", email: "asha@pillai.in" }, by: aryan }));
    await h.run(retryReply({ messageId, by: aryan, now: at(60) }));
    assert.equal((await send(at(61))).done, 1);
    assert.deepEqual(h.sent.at(-1)?.to, ["asha@pillai.in"]);
    assert.equal((await item(r.id))?.unsent, false);
    assert.equal(await failure(retryReply({ messageId, by: aryan })), "EditRefused", "it has gone");
  });

  test("a crew note is in the thread and nowhere the client can see", async () => {
    const r = await ask("Dev Shah", "dev@kite.in", "Kite", "A dashboard");
    await h.run(addNote({ projectId: r.projectId, body: "Budget is tight", by: aryan, now: at(20) }));
    const { threads } = await inbox();
    assert.ok(threads.find((t) => t.id === r.projectId)?.entries.some((e) => e.kind === "note" && e.body === "Budget is tight"));
    assert.ok(!JSON.stringify(await h.run(loadPortalProject(r.projectId, { kind: "crew" }))).includes("Budget is tight"));
    assert.equal((await item(r.id))?.answered, false, "a note is not an answer");
  });

  test("spam leaves the Inbox, the Pipeline and the digest, stops being shared, and can be put back", async () => {
    const r = await ask("Win Big", "win@prize.biz", "", "You have won");
    await h.run(editProject({ projectId: r.projectId, rev: 0, change: { kind: "share" }, by: aryan }));
    await h.run(setSpam({ requestId: r.id, spam: true, by: aryan, now: at(20) }));
    const listed = async () => (await h.run(loadPipeline("2026-12-06"))).rows.some((x) => x.id === r.projectId);
    assert.equal(await listed(), false);
    assert.equal((await item(r.id))?.spam, true);
    assert.equal(await whoIs(db, "win@prize.biz"), null);
    assert.equal(await failure(replyToClient({ projectId: r.projectId, body: "No", after: null, by: aryan })), "EditRefused");

    await h.run(tick(new Date("2026-12-07T04:00:00Z")));
    assert.ok(h.sent.some((m) => /project request/.test(m.subject) && /Tidal/.test(m.text)));
    assert.ok(!h.sent.some((m) => /You have won/.test(m.text)));
    await h.run(setSpam({ requestId: r.id, spam: false, by: aryan }));
    assert.equal(await listed(), true);
    assert.equal((await db.select().from(request).where(eq(request.id, r.id)))[0]?.mailedAt, null, "the next digest has it");
  });

  test("a closed, paused or waiting project's request is not in the Inbox", async () => {
    for (const change of [{ kind: "close" }, { kind: "pause" }, { kind: "ball", ball: "client" }] as const) {
      const r = await ask("Old", `old-${change.kind}@x.in`, `Old ${change.kind}`, "Something");
      assert.ok(await item(r.id));
      await h.run(editProject({ projectId: r.projectId, rev: 0, change, by: aryan }));
      assert.equal(await item(r.id), undefined, change.kind);
    }
  });

  test("New request files a project owned by whoever adds it, under the client with that email, outside the Inbox", async () => {
    const base: NewRequest = { name: "Priya Shetty", company: "Lumen Clinics", email: "", details: "Patients book by phone", source: "Referral", referrer: "Nikhil Rao" };
    const before = (await inbox()).items.length;
    const { projectId } = await h.run(addRequest({ request: base, by: aryan, now: at(5) }));
    const p = await projectOf(projectId);
    assert.deepEqual([projectId, p?.ownerId, p?.sourceLabel, p?.referrer], ["lumen-clinics", "aryan", "Referral", "Nikhil Rao"]);
    assert.equal((await db.select().from(client).where(eq(client.id, "lumen-clinics")))[0]?.contactEmail, null);
    assert.equal((await inbox()).items.length, before);
    assert.deepEqual(
      (await db.select().from(activity).where(eq(activity.projectId, projectId))).map((a) => a.text),
      ["Aryan added it, referred by Nikhil Rao"],
    );
    // a call from a client we know joins them; a referrer typed before switching to Call is dropped
    const known = await h.run(addRequest({ request: { ...base, name: "Ravi", company: "Whatever", email: "RAVI@tidal.in", source: "Call" }, by: aryan }));
    const k = await projectOf(known.projectId);
    assert.deepEqual([k?.clientId, k?.name, k?.referrer], ["tidal", "Tidal", null]);
  });

  test("editing a shared client's contact moves the sign-in; it can't be cleared, and an old copy of it is refused", async () => {
    const r = await ask("Leena Das", "leena@old.in", "Das Prints", "A catalogue");
    await h.run(editProject({ projectId: r.projectId, rev: 0, change: { kind: "share" }, by: aryan }));
    const old = { name: "Leena Das", role: "", email: "leena@old.in" };
    const edit = (from: Contact, to: Contact) => editContact({ projectId: r.projectId, from, to, by: aryan });
    assert.equal(await failure(edit(old, { ...old, email: "" })), "EditRefused");
    assert.equal(await failure(edit(old, { name: "Leena Das", role: "Owner", email: "leena@new.in" })), "ok");
    assert.equal(await whoIs(db, "leena@old.in"), null);
    assert.equal((await whoIs(db, "leena@new.in"))?.kind, "client");
    assert.equal(await failure(edit(old, { ...old, name: "Someone else" })), "StaleEdit");
    const [row] = await db.select().from(audit).where(eq(audit.projectId, r.projectId)).orderBy(audit.id).offset(1);
    assert.deepEqual([row?.action, row?.before.email, row?.after.email], ["contact", "leena@old.in", "leena@new.in"]);
  });
});
