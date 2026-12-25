// Broadcasts and social posts on a real Postgres (lib/broadcasts, lib/social), from a first draft to an inbox, an unsubscribe
// and a post marked as up. Run: `pnpm test:db` (needs Docker).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { Effect } from "effect";
import { peopleIn, PER_DAY, type Audience } from "@/lib/broadcasts/audience";
import { readToken } from "@/lib/broadcasts/link";
import { loadBroadcast, loadBroadcasts } from "@/lib/broadcasts/load";
import { cancelBroadcast, deleteBroadcast, newBroadcast, retryBroadcast, saveBroadcast, sendBroadcast, setUnsubscribed, testBroadcast } from "@/lib/broadcasts/write";
import type { Database, Db } from "@/lib/db/db";
import { audit, client, crew, outbox, project, referrer, request, socialPost } from "@/lib/db/schema";
import type { Mailer } from "@/lib/jobs/mail";
import { enqueue } from "@/lib/jobs/outbox";
import { sendSoon, tick } from "@/lib/jobs/tick";
import { noBusiness } from "@/lib/invoices/details";
import { saveBusiness } from "@/lib/invoices/write";
import { editProject, type Editor } from "@/lib/projects/edit";
import { addRequest } from "@/lib/requests/add";
import { loadPost, loadPosts } from "@/lib/social/load";
import { deletePost, movePost, newPost, savePost } from "@/lib/social/write";
import { startHarness } from "./harness";

process.env.BETTER_AUTH_SECRET = "a secret for the test";
const aryan: Editor = { id: "aryan", name: "Aryan", initials: "AK" };
const mayank: Editor = { id: "mayank", name: "Mayank", initials: "MK" };
// before 09:00 in India, so no tick here sends the digest
const T0 = new Date("2026-09-14T19:00:00Z");
const at = (s: number) => new Date(T0.getTime() + s * 1000);
const day = (d: number, s = 0) => at(d * 86_400 + s);

describe("broadcasts and social on Postgres", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let db: Database;

  const failure = <A, E extends { _tag: string }>(e: Effect.Effect<A, E, Db | Mailer>) => h.run(e.pipe(Effect.as("ok"), Effect.catch((x: E) => Effect.succeed(x._tag))));
  const one = async (id: number) => {
    const b = await h.run(loadBroadcast(id));
    if (!b) throw new Error(`no broadcast ${id}`);
    return b;
  };
  /** a client with one project, shared or not */
  const someone = async (name: string, email: string, { shared = true } = {}) => {
    const { projectId } = await h.run(addRequest({ request: { name, company: `${name} Ltd`, email, details: "A site", source: "Call", referrer: "" }, by: aryan, now: day(-3) }));
    const change = async (kind: "share" | "unshare", now: Date) => {
      const [p] = await db.select({ rev: project.rev }).from(project).where(eq(project.id, projectId));
      await h.run(editProject({ projectId, rev: p?.rev ?? 0, change: { kind }, by: aryan, now }));
    };
    if (shared) await change("share", day(-3));
    return { projectId, change };
  };
  const written = async (audience: Audience, subject = "December at BLANK") => {
    const { id } = await h.run(newBroadcast({ by: mayank, now: at(0) }));
    const { rev } = await h.run(saveBroadcast({ id, rev: (await one(id)).rev, content: { subject, body: "Hi {first name},\n\nWe close on [these days](https://blank.test/days).", audience } }));
    return { id, rev };
  };
  const seen = async (id: number) => {
    const b = await one(id);
    return peopleIn(b.audience, b.lists).people.map((p) => p.email);
  };
  /** what the fake Resend took since `from`, without anything that isn't a broadcast */
  const mail = (from: number) => h.sent.slice(from).filter((m) => m.idempotencyKey.startsWith("broadcast:"));

  before(async () => {
    h = await startHarness();
    db = await h.db();
    await db.update(crew).set({ email: "aryan@blank.test" }).where(eq(crew.id, "aryan"));
    await db.update(crew).set({ email: "mayank@blank.test" }).where(eq(crew.id, "mayank"));
  });
  after(async () => {
    await h?.stop();
  });

  test("who is on the lists: clients we shared a project with, once each, and referrers who still refer", async () => {
    await someone("Dr. Priya Shetty", "Priya@Lumen.test");
    await db.insert(client).values({ id: "lumen-two", name: "Lumen Two", contactName: "Priya S", contactEmail: "priya@lumen.test " });
    await db.insert(project).values({ id: "lumen-two", clientId: "lumen-two", name: "Lumen Two", summary: "", ball: "us", sourceLabel: "Call", dueOn: "2026-10-01", sharedAt: day(-2) });
    await someone("Never Shared", "never@x.test", { shared: false });
    await (await someone("Was Shared", "was@x.test")).change("unshare", day(-1));
    await (await someone("A Slip", "slip@x.test")).change("unshare", day(-3, 20));
    const spam = await someone("Spam", "spam@x.test");
    await db.insert(request).values({ projectId: spam.projectId, name: "Spam", email: "spam@x.test", company: "", origin: "", country: "", details: "Buy links", spamAt: at(0) });
    await db.insert(referrer).values([
      { id: "ravi", name: "Ravi Menon", email: "ravi@x.test", takes: "upi" },
      { id: "priya", name: "Priya", email: "priya@lumen.test", takes: "credit" },
      { id: "gone", name: "Gone", email: "gone@x.test", takes: "upi", endedAt: at(0) },
      { id: "no-email", name: "No email", takes: "upi" },
    ]);
    const { lists } = await h.run(loadBroadcasts());
    const emails = (a: Audience) => peopleIn(a, lists).people.map((p) => p.email).sort();
    assert.deepEqual(emails("clients"), ["priya@lumen.test", "was@x.test"]);
    assert.deepEqual(emails("referrers"), ["priya@lumen.test", "ravi@x.test"]);
    assert.deepEqual(emails("everyone"), ["priya@lumen.test", "ravi@x.test", "was@x.test"]);
  });

  test("written by one, tested, sent by an admin, taken back, sent again: each person gets it once", async () => {
    const started = await h.run(newBroadcast({ by: mayank }));
    assert.equal((await h.run(newBroadcast({ by: mayank }))).id, started.id, "an empty one is used again");
    assert.equal(await failure(testBroadcast({ id: started.id, rev: 0, by: mayank })), "EditRefused", "nothing in it");
    const { id, rev } = await written("everyone", "{first name}, December at BLANK");
    assert.equal(await failure(saveBroadcast({ id, rev: rev - 1, content: { subject: "", body: "", audience: "clients" } })), "StaleEdit");

    let from = h.sent.length;
    assert.deepEqual(await h.run(testBroadcast({ id, rev, by: mayank, now: at(0) })).then(({ to, already }) => [to, already]), ["mayank@blank.test", false]);
    assert.equal((await h.run(testBroadcast({ id, rev, by: mayank, now: at(1) }))).already, true);
    await h.run(tick(at(2)));
    const tests = h.sent.slice(from);
    assert.deepEqual(tests.map((m) => [m.to[0], m.subject]), [["mayank@blank.test", "Test: Mayank, December at BLANK"]]);
    assert.match(tests[0]?.text ?? "", /Hi Mayank,/);

    const list = await seen(id);
    assert.equal(await failure(sendBroadcast({ id, rev, seen: list, at: null, by: aryan, now: at(10) })), "EditRefused", "we have no postal address yet");
    assert.doesNotMatch(tests[0]?.text ?? "", /BLANK, \d/, "a test to ourselves can do without it");
    const at12 = { ...noBusiness, legalName: "Name Surname", address: "12 Example Road,\n  Indiranagar\nBengaluru 560038" };
    await h.run(saveBusiness({ rev: 0, details: at12, nextSeq: null, by: aryan }));
    assert.equal((await h.run(testBroadcast({ id, rev, by: mayank, now: at(3) }))).already, false, "the one they have doesn't show it");
    await h.run(tick(at(4)));
    assert.match(h.sent.at(-1)?.text ?? "", /BLANK, 12 Example Road/);
    assert.equal(await failure(sendBroadcast({ id, rev, seen: list.slice(1), at: null, by: aryan, now: at(10) })), "StaleEdit", "the list they saw isn't the list");
    assert.equal(await failure(sendBroadcast({ id, rev, seen: list, at: at(5), by: aryan, now: at(10) })), "EditRefused", "a time that has gone");
    await h.run(sendBroadcast({ id, rev, seen: list, at: day(1), by: aryan, now: at(10) }));
    assert.deepEqual([(await one(id)).state, (await one(id)).people], ["scheduled", 3]);
    assert.equal(await failure(saveBroadcast({ id, rev: rev + 1, content: { subject: "Other", body: "", audience: "clients" } })), "StaleEdit", "the words are fixed");
    assert.equal(await failure(deleteBroadcast({ id, by: aryan })), "EditRefused");
    await h.run(cancelBroadcast({ id, by: aryan, now: at(20) }));
    assert.equal((await one(id)).state, "draft");
    assert.equal(await db.$count(outbox, eq(outbox.kind, "broadcast")), 0);

    from = h.sent.length;
    await h.run(sendBroadcast({ id, rev: rev + 2, seen: list, at: null, by: aryan, now: at(30) }));
    await h.run(tick(at(35)));
    assert.equal(mail(from).length, 0, "10 seconds to undo");
    await h.run(tick(at(41)));
    await h.run(tick(at(101)));
    assert.deepEqual(mail(from).map((m) => m.to[0]).sort(), ["priya@lumen.test", "ravi@x.test", "was@x.test"]);
    const priya = mail(from).find((m) => m.to[0] === "priya@lumen.test");
    assert.equal(priya?.subject, "Priya, December at BLANK");
    assert.deepEqual([priya?.from, priya?.reply_to], ["Aryan at Blank <requests@blankinterfaces.com>", "aryan@blank.test"]);
    assert.match(priya?.text ?? "", /Hi Priya,[\s\S]*https:\/\/blank\.test\/days[\s\S]*From Aryan at BLANK[\s\S]*worked on a project[\s\S]*\/unsubscribe\/[\s\S]*BLANK, 12 Example Road, Indiranagar, Bengaluru 560038/);
    assert.equal(await failure(cancelBroadcast({ id, by: aryan })), "EditRefused", "too late");
    const done = await one(id);
    assert.deepEqual([done.state, done.tally, done.sentBy], ["sent", { sent: 3, waiting: 0, failed: 0, skipped: 0 }, "Aryan"]);
    assert.deepEqual((await db.select({ a: audit.action }).from(audit).where(sql`${audit.action} like '%broadcast'`).orderBy(audit.id)).map((r) => r.a), ["new broadcast", "send broadcast", "cancel broadcast", "send broadcast"]);
  });

  test("the link in one takes that person off every list, even one already on its way", async () => {
    const from = h.sent.length;
    const { id, rev } = await written("everyone", "The second one");
    await h.run(sendBroadcast({ id, rev, seen: await seen(id), at: day(1), by: aryan, now: at(200) }));
    const first = mail(0).find((m) => m.to[0] === "ravi@x.test");
    const headers = first?.headers ?? {};
    assert.equal(headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
    const token = /\/api\/unsubscribe\/([^>]+)>$/.exec(headers["List-Unsubscribe"] ?? "")?.[1] ?? "";
    assert.ok(first?.text.includes(`/unsubscribe/${token}`), "the link in the email is the same one");
    const said = readToken(token);
    assert.equal(said?.email, "ravi@x.test");
    if (!said) return;
    await h.run(setUnsubscribed({ ...said, off: true, now: at(300) }));
    await h.run(setUnsubscribed({ ...said, off: true, now: at(301) }));
    await h.run(tick(day(1, 1)));
    assert.deepEqual(mail(from).map((m) => m.to[0]).sort(), ["priya@lumen.test", "was@x.test"]);
    const b = await one(id);
    assert.deepEqual([b.state, b.tally], ["sent", { sent: 2, waiting: 0, failed: 0, skipped: 1 }]);
    const all = await h.run(loadBroadcasts());
    assert.deepEqual(all.gone.map((g) => [g.email, g.from?.id]), [["ravi@x.test", said.broadcastId]]);
    assert.equal(all.broadcasts.find((x) => x.id === said.broadcastId)?.left, 1);
    assert.deepEqual(peopleIn("referrers", all.lists).left.map((p) => p.email), ["ravi@x.test"]);
    await h.run(setUnsubscribed({ ...said, off: false }));
    assert.equal((await h.run(loadBroadcasts())).gone.length, 0, "back on, by their own hand");
  });

  test("an address that failed goes again, and one that is nobody's any more doesn't", async () => {
    const { id, rev } = await written("clients", "The third one");
    await h.run(sendBroadcast({ id, rev, seen: await seen(id), at: null, by: aryan, now: day(2) }));
    await db.update(client).set({ contactEmail: "new@x.test" }).where(eq(client.contactEmail, "was@x.test"));
    h.answers.push(422);
    await h.run(tick(day(2, 11)));
    const b = await one(id);
    assert.deepEqual([b.state, b.tally], ["sent", { sent: 0, waiting: 0, failed: 2, skipped: 0 }]);
    await h.run(retryBroadcast({ id, by: aryan, now: day(2, 60) }));
    await h.run(tick(day(2, 61)));
    assert.deepEqual((await one(id)).recipients.map((r) => [r.email, r.state]).sort(), [["priya@lumen.test", "sent"], ["was@x.test", "failed"]]);
  });

  test("a long list goes 5 at a time, behind every other email, and stops at 60 a day", async () => {
    for (let i = 0; i < 70; i++) {
      await db.insert(client).values({ id: `many-${i}`, name: `Many ${i}`, contactName: `Person ${i}`, contactEmail: `p${i}@many.test` });
      await db.insert(project).values({ id: `many-${i}`, clientId: `many-${i}`, name: `Many ${i}`, summary: "", ball: "us", sourceLabel: "Call", dueOn: "2026-10-01", sharedAt: day(3) });
    }
    const { id, rev } = await written("clients", "To many");
    const list = await seen(id);
    await h.run(sendBroadcast({ id, rev, seen: list, at: null, by: aryan, now: day(5) }));
    const sentAt = async () => (await one(id)).tally.sent;
    // 25 other jobs are due: the tick runs 20 of them and no broadcast, then the other 5 and a lot of ours
    await db.transaction(async (tx) => {
      for (let i = 0; i < 25; i++) await enqueue(tx, { kind: "digest", key: `digest:test-${i}`, runAfter: day(5, 30) });
    });
    await h.run(tick(day(5, 60)));
    assert.equal(await sentAt(), 0, "other emails first");
    await h.run(tick(day(5, 120)));
    assert.equal(await sentAt(), 5);
    assert.equal((await one(id)).state, "sending");
    for (let i = 0; i < 20; i++) await h.run(tick(day(5, 180 + i * 60)));
    assert.equal(await sentAt(), PER_DAY);
    await Promise.all([h.run(tick(day(5, 2000))), h.run(tick(day(5, 2000)))]);
    assert.equal(await sentAt(), PER_DAY, "two ticks together don't go past it");
    for (let i = 0; i < 4; i++) await h.run(tick(day(6, 200 + i * 400)));
    assert.deepEqual([await sentAt(), (await one(id)).state], [list.length, "sent"]);
    const got = mail(0).filter((m) => m.subject === "To many").map((m) => m.to[0]);
    assert.equal(new Set(got).size, got.length, "nobody twice");
  });

  test("a request that sent one stays until it has gone, and doesn't wait on what can't go today", { timeout: 30_000 }, async () => {
    await db.delete(outbox);
    const { id, rev } = await written("clients", "At once");
    const to = await seen(id);
    const from = h.sent.length;
    // pressed a while ago, so its 10 seconds end in a moment
    await h.run(sendBroadcast({ id, rev, seen: to, at: null, by: aryan, now: new Date(Date.now() - 9_500) }));
    await h.run(sendSoon(20_000));
    assert.equal(mail(from).length, PER_DAY, "lot after lot, up to the day's number");
    // the rest are due and can't go; an email someone else presses still does, and nobody waits for the rest
    await enqueue(db, { kind: "digest", key: "digest:pressed", runAfter: new Date(Date.now() + 700) });
    const started = Date.now();
    await h.run(sendSoon(20_000));
    const [pressed] = await db.select().from(outbox).where(eq(outbox.key, "digest:pressed"));
    assert.ok(pressed?.doneAt);
    assert.ok(Date.now() - started < 5_000);
  });

  test("a post is written, approved by an admin, put up by hand and marked with its address", async () => {
    const { id } = await h.run(newPost({ by: mayank, now: at(0) }));
    const content = { channel: "x" as const, body: "a".repeat(270), link: "blankinterfaces.com/work/lumen", goesOn: "2026-09-16" };
    const move = (rev: number, to: Parameters<typeof movePost>[0]["move"], by = aryan, admin = by === aryan) => failure(movePost({ id, rev, move: to, admin, by, now: day(2) }));
    assert.equal(await move(0, { to: "approved" }), "EditRefused", "no words");
    let { rev } = await h.run(savePost({ id, rev: 0, content }));
    assert.equal(await move(rev, { to: "approved" }), "EditRefused", "too long with its link");
    ({ rev } = await h.run(savePost({ id, rev, content: { ...content, body: "Patients book from their phone." } })));
    assert.equal(await move(rev, { to: "approved" }, mayank), "EditRefused", "approving is an admin's");
    assert.equal(await move(rev - 1, { to: "approved" }), "StaleEdit", "not the words they read");
    assert.equal(await move(rev, { to: "posted", address: "https://x.com/blank/status/1", on: "2026-09-16" }), "EditRefused", "not approved");
    assert.equal(await move(rev, { to: "approved" }), "ok");
    rev++;
    assert.equal(await failure(savePost({ id, rev, content })), "StaleEdit", "the words are locked");
    ({ rev } = await h.run(savePost({ id, rev, content: { ...content, body: "Patients book from their phone.", goesOn: "2026-09-15" } })));
    assert.equal(await failure(deletePost({ id, by: aryan })), "EditRefused");
    assert.equal(await move(rev, { to: "posted", address: "https://linkedin.com/posts/1", on: "2026-09-16" }, mayank), "EditRefused", "another channel's address");
    assert.equal(await move(rev, { to: "posted", address: "https://x.com/blank/status/1", on: "2026-09-30" }, mayank), "EditRefused", "a day to come");
    assert.equal(await move(rev, { to: "posted", address: "x.com/blank/status/1", on: "2026-09-16" }, mayank), "ok");
    const [p] = await h.run(loadPosts());
    assert.deepEqual([p?.state, p?.postedUrl, p?.goesOn, p?.by.name, p?.approvedBy?.name], ["posted", "https://x.com/blank/status/1", "2026-09-16", "Mayank", "Aryan"]);
    assert.equal(await move(rev + 1, { to: "drafted" }), "EditRefused");
    assert.equal(await move(rev + 1, { to: "approved" }, mayank), "ok", "marked by mistake");
    assert.equal(await move(rev + 2, { to: "drafted" }, mayank), "ok");
    assert.deepEqual((await h.run(loadPost(id)))?.history.map((e) => e.text), ["Mayank took it back to a draft", "Mayank said it isn't posted after all", "Mayank posted it", "Aryan approved it", "Mayank started it"]);
    await h.run(deletePost({ id, by: mayank }));
    assert.equal(await db.$count(socialPost), 0);
    assert.equal(await db.$count(audit, and(eq(audit.action, "delete post"), isNotNull(audit.crewId))), 1);
  });
});
