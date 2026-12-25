// Applications on a real Postgres, from the /apply form to the end: sent once however often it is tapped, noted, moved,
// given to someone, answered by email, undone, sent again after a failure, and deleted with nothing left behind.
// Run: `pnpm test:db` (needs Docker).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { eq, sql } from "drizzle-orm";
import { Effect, Logger, Option } from "effect";
import { decodeApply, isComplete } from "@/lib/applications/body";
import { countNew, loadApplications } from "@/lib/applications/load";
import { A_DAY, saveApplication } from "@/lib/applications/save";
import { changeApplication, deleteApplication, noteApplication, replyToApplicant, retryApplicantReply, undoApplicantReply } from "@/lib/applications/write";
import type { Database, Db } from "@/lib/db/db";
import { application, applicationNote, audit, crew, outbox } from "@/lib/db/schema";
import type { Mailer } from "@/lib/jobs/mail";
import { drain } from "@/lib/jobs/outbox";
import { handlers } from "@/lib/jobs/tick";
import type { Editor } from "@/lib/projects/edit";
import { startHarness } from "./harness";

const aryan: Editor = { id: "aryan", name: "Aryan", initials: "AK" };
const mayank: Editor = { id: "mayank", name: "Mayank", initials: "MK" };
const T0 = new Date("2026-12-06T04:00:00Z");
const at = (s: number) => new Date(T0.getTime() + s * 1000);

describe("applications on Postgres", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let db: Database;
  let visits = 0;

  /** what the form posts, through the route's own decoding */
  const post = async (fields: Record<string, string>, visit = `visit-apply-${String(++visits).padStart(4, "0")}`, now = T0) => {
    const body = await h.run(decodeApply(JSON.stringify({ visit, ...fields })));
    if (Option.isNone(body)) return "not json";
    const { visit: v, website, ...answers } = body.value;
    if (website) return "honeypot";
    if (!isComplete(answers)) return "incomplete";
    return h.run(saveApplication(v, answers, now));
  };
  const sam = { name: "Sam Rao", email: "Sam@Rao.test", role: "Frontend", links: "rao.test, https://github.com/sam", body: "I build seat pickers." };
  const list = async (now = at(60)) => (await h.run(loadApplications(now))).applications;
  const find = async (email: string, now?: Date) => {
    const a = (await list(now)).find((x) => x.email === email);
    assert.ok(a, `no application from ${email}`);
    return a;
  };
  const send = (now: Date) => h.run(drain({ applicant: handlers.applicant }, { now: () => now }));
  const failure = <A, E extends { _tag: string }>(e: Effect.Effect<A, E, Db | Mailer>) => h.run(e.pipe(Effect.as("ok"), Effect.catch((x: E) => Effect.succeed(x._tag))));

  before(async () => {
    h = await startHarness();
    db = await h.db();
    await db.update(crew).set({ email: "aryan@blank.test", role: "admin" }).where(eq(crew.id, "aryan"));
    await db.update(crew).set({ email: "mayank@blank.test", role: "member" }).where(eq(crew.id, "mayank"));
  });
  after(async () => {
    await h?.stop();
  });

  test("the form saves one application however often it is sent, and never a bot's or an incomplete one", async () => {
    const taps = await Promise.all([1, 2, 3].map(() => post(sam, "visit-double-tap")));
    assert.deepEqual(taps.sort(), ["repeat", "repeat", "saved"]);
    assert.equal(await post({ ...sam, website: "http://spam.test" }), "honeypot");
    for (const missing of ["name", "role", "body"]) assert.equal(await post({ ...sam, [missing]: "  " }), "incomplete");
    assert.equal(await post({ ...sam, email: "sam" }), "incomplete");
    assert.equal(await post({ ...sam, email: "nolinks@rao.test", links: "" }), "saved");
    assert.equal((await list()).length, 2);
    assert.equal(await h.run(countNew()), 2);
    assert.equal((await find("sam@rao.test")).step, "new");
  });

  test(`one address can send ${A_DAY} a day, even all at once`, async () => {
    const many = await Promise.all([1, 2, 3, 4, 5].map((n) => post({ ...sam, email: n % 2 ? "MANY@rao.test" : "many@rao.test", body: `Try ${n}` })));
    assert.equal(many.filter((r) => r === "saved").length, A_DAY);
    assert.equal(many.filter((r) => r === "limited").length, 2);
    assert.equal(await post({ ...sam, email: "many@rao.test", body: "The next day" }, undefined, at(86_401)), "saved");
  });

  test("the crew notes, moves and hands it over, and an edit on an old page is refused by name", async () => {
    const a = await find("sam@rao.test");
    await h.run(noteApplication({ id: a.id, body: " Strong. Call her. ", by: mayank, now: at(1) }));
    const { rev } = await h.run(changeApplication({ id: a.id, rev: a.rev, change: { kind: "owner", ownerId: "mayank" }, by: aryan, now: at(2) }));
    const stale = await h.run(changeApplication({ id: a.id, rev: a.rev, change: { kind: "step", step: "offer" }, by: mayank, now: at(5) }).pipe(Effect.flip));
    assert.deepEqual(stale._tag === "StaleEdit" && [stale.by, stale.secondsAgo], ["Aryan", 3]);
    await h.run(changeApplication({ id: a.id, rev, change: { kind: "step", step: "offer" }, by: mayank, now: at(6) }));
    assert.equal(await failure(changeApplication({ id: a.id, rev: rev + 1, change: { kind: "owner", ownerId: "nobody" }, by: aryan })), "EditRefused");
    assert.equal(await failure(noteApplication({ id: a.id, body: "  ", by: mayank })), "EditRefused");
    const now = await find("sam@rao.test");
    assert.deepEqual([now.step, now.ownerId, now.notes.map((n) => [n.author.name, n.body])], ["offer", "mayank", [["Mayank", "Strong. Call her."]]]);
  });

  test("a reply is emailed once after 10 seconds, starts the talking, and Undo takes all of it back", async () => {
    await post({ ...sam, email: "neha@rao.test", name: "Neha" });
    const a = await find("neha@rao.test");
    const first = await h.run(replyToApplicant({ id: a.id, body: "Can we talk on Friday?", after: null, by: mayank, now: at(10) }));
    assert.deepEqual([(await find("neha@rao.test")).step, (await find("neha@rao.test")).ownerId], ["talking", "mayank"]);
    assert.equal(await failure(undoApplicantReply({ replyId: first.replyId, by: aryan })), "EditRefused", "only whoever wrote it");
    assert.equal((await h.run(undoApplicantReply({ replyId: first.replyId, by: mayank, now: at(12) }))).body, "Can we talk on Friday?");
    const back = await find("neha@rao.test");
    assert.deepEqual([back.step, back.ownerId, back.replies], ["new", null, []]);
    assert.equal((await send(at(60))).done, 0);

    const again = await h.run(replyToApplicant({ id: a.id, body: "Can we talk on Monday?", after: null, by: mayank, now: at(70) }));
    assert.equal(await failure(replyToApplicant({ id: a.id, body: "Me too", after: null, by: aryan, now: at(71) })), "StaleEdit", "nobody gets two first answers");
    assert.equal((await send(at(75))).done, 0, "still inside the undo window");
    assert.equal((await send(at(81))).done, 1);
    assert.equal((await send(at(300))).done, 0);
    const mail = h.sent.at(-1);
    assert.deepEqual([mail?.from, mail?.to, mail?.reply_to, mail?.subject], ["Mayank at Blank <requests@blankinterfaces.com>", ["neha@rao.test"], "mayank@blank.test", "Your application"]);
    assert.match(mail?.text ?? "", /Can we talk on Monday\?[\s\S]*I build seat pickers\./);
    assert.doesNotMatch(mail?.text ?? "", /Strong/);
    assert.equal(await failure(undoApplicantReply({ replyId: again.replyId, by: mayank })), "EditRefused", "it has gone");
    assert.equal((await find("neha@rao.test")).replies[0]?.state, "sent");
  });

  test("undoing a first reply leaves the application with whoever is still writing to them", async () => {
    await post({ ...sam, email: "two@rao.test", name: "Tara" });
    const { id } = await find("two@rao.test");
    const now = async () => {
      const a = await find("two@rao.test");
      return [a.step, a.ownerId, a.replies.length];
    };
    const first = await h.run(replyToApplicant({ id, body: "First", after: null, by: aryan, now: at(1000) }));
    const second = await h.run(replyToApplicant({ id, body: "Second", after: first.replyId, by: mayank, now: at(1003) }));
    await h.run(undoApplicantReply({ replyId: first.replyId, by: aryan, now: at(1005) }));
    assert.deepEqual(await now(), ["talking", "aryan", 1]);
    await h.run(undoApplicantReply({ replyId: second.replyId, by: mayank, now: at(1006) }));
    assert.deepEqual(await now(), ["new", null, 0], "nobody has answered them now");
  });

  test("a reply that fails says so without the address, and can be sent again", async () => {
    const a = await find("neha@rao.test");
    const { replyId } = await h.run(replyToApplicant({ id: a.id, body: "Monday at 4, then.", after: a.replies.at(-1)?.id ?? null, by: aryan, now: at(400) }));
    h.answers.push(422);
    assert.equal((await send(at(420))).dead, 1);
    const failed = (await find("neha@rao.test")).replies.at(-1);
    assert.deepEqual([failed?.id, failed?.state], [replyId, "failed"]);
    const [job] = await db.select().from(outbox).where(eq(outbox.id, replyId));
    assert.equal(job?.lastError, "Resend 422");
    await h.run(retryApplicantReply({ replyId, by: aryan, now: at(430) }));
    assert.equal((await send(at(431))).done, 1);
    assert.equal((await find("neha@rao.test")).replies.at(-1)?.state, "sent");
  });

  test("only an admin deletes one, its waiting reply never goes, and nothing about them is left", async () => {
    const a = await find("neha@rao.test");
    await h.run(noteApplication({ id: a.id, body: "Neha said yes", by: mayank }));
    await h.run(replyToApplicant({ id: a.id, body: "One more thing", after: a.replies.at(-1)?.id ?? null, by: aryan, now: at(500) }));
    assert.equal(await failure(deleteApplication({ id: a.id, by: mayank })), "EditRefused");
    const mails = h.sent.length;
    await h.run(deleteApplication({ id: a.id, by: aryan, now: at(501) }));
    await send(at(600));
    assert.equal(h.sent.length, mails);
    assert.equal((await db.select().from(application).where(eq(application.id, a.id))).length, 0);
    assert.equal((await db.select().from(applicationNote).where(eq(applicationNote.applicationId, a.id))).length, 0);
    const kept = JSON.stringify([await db.select().from(audit), await db.select().from(outbox)]);
    for (const word of ["neha", "Neha", "Friday", "Monday", "One more thing", "seat pickers"]) assert.ok(!kept.includes(word), `"${word}" is still stored`);
    assert.ok(!(await list()).some((x) => x.id === a.id));
    assert.ok((await find("sam@rao.test")).notes.length === 1, "nobody else's is touched");
  });

  test("a failed save logs nothing they wrote", async () => {
    await db.execute(sql`alter table application rename column body to body_away`);
    const lines: string[] = [];
    const keep = Logger.layer([Logger.make((o) => void lines.push(Logger.formatJson.log(o)))]);
    try {
      const answers = { ...sam, email: "secret@rao.test" };
      const caught = await h.run(saveApplication("visit-broken-1", answers).pipe(Effect.catchTag("DbError", (e) => Effect.logError("apply: not saved", e.cause).pipe(Effect.as(e))), Effect.provide(keep)));
      const said = `${lines.join()} ${JSON.stringify(caught)} ${String(typeof caught === "string" ? caught : caught.cause)}`;
      assert.match(said, /42703/);
      assert.doesNotMatch(said, /secret@rao|Sam Rao|seat pickers/);
    } finally {
      await db.execute(sql`alter table application rename column body_away to body`);
    }
  });
});
