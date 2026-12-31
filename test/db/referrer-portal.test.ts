// Referrers and clients signing in to /c with a card of their own, on a real Postgres: who `whoIs` lets in, the first visit
// saved once, a referrer's invite and the crew's answer with its email and Undo. Run: `pnpm test:db` (needs Docker).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { Effect } from "effect";
import { whoIs } from "@/lib/auth/auth";
import type { Database, Db } from "@/lib/db/db";
import { crew, outbox, project, referralInvite, referrer } from "@/lib/db/schema";
import type { Mailer } from "@/lib/jobs/mail";
import { drain } from "@/lib/jobs/outbox";
import { handlers } from "@/lib/jobs/tick";
import { meOf, savePerson, welcome } from "@/lib/people/person";
import type { Editor } from "@/lib/projects/edit";
import { noReferrer } from "@/lib/referrals/details";
import { answerInvite, askInvite, readInvitesBy, readWaitingInvites, undoInviteAnswer } from "@/lib/referrals/invite";
import { addReferrer, endReferrer } from "@/lib/referrals/write";
import { saveRequest } from "@/lib/requests/save";
import { startHarness } from "./harness";

const aryan: Editor = { id: "aryan", name: "Aryan", initials: "AK" };
const T0 = new Date("2026-12-01T06:00:00Z");
const at = (s: number) => new Date(T0.getTime() + s * 1000);

describe("referrers and clients in /c", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let db: Database;
  const outcome = <A, E extends { _tag: string; reason?: string }>(e: Effect.Effect<A, E, Db | Mailer>) => h.run(e.pipe(Effect.as("done"), Effect.catch((x: E) => Effect.succeed(x.reason ?? x._tag))));

  before(async () => {
    h = await startHarness();
    db = await h.db();
    await db.update(crew).set({ email: "aryan@blank.test" }).where(eq(crew.id, "aryan"));
  });
  after(async () => {
    await h?.stop();
  });

  test("a referrer signs in with no project, a client who refers is one person, and an ended referrer doesn't", async () => {
    await h.run(addReferrer({ details: { ...noReferrer, name: "Kunal Parikh", email: "Kunal@Friend.test" }, by: aryan, now: at(0) }));
    const kunal = await whoIs(db, "kunal@friend.test");
    assert.deepEqual(kunal, { kind: "client", name: "Kunal Parikh", projectIds: [], referrerId: "kunal-parikh" });

    const { projectId } = await h.run(saveRequest("visit-portal-0001", { name: "Priya Shetty", email: "priya@lumen.test", company: "Lumen", details: "Patients book by phone" }, { origin: "", country: "IN", lines: {} }, { referrerId: null, at: at(0) }));
    assert.equal(await whoIs(db, "priya@lumen.test"), null, "not until a project is shared");
    await db.update(project).set({ sharedAt: at(1) }).where(eq(project.id, projectId));
    await h.run(addReferrer({ details: { ...noReferrer, name: "Priya Shetty", email: "priya@lumen.test" }, by: aryan, now: at(2) }));
    const priya = await whoIs(db, "priya@lumen.test");
    assert.equal(priya?.kind, "client");
    assert.deepEqual(priya?.kind === "client" && [priya.projectIds, priya.referrerId], [[projectId], "priya-shetty"]);

    await h.run(endReferrer({ id: "kunal-parikh", ended: true, by: aryan, now: at(3) }));
    assert.equal(await whoIs(db, "kunal@friend.test"), null);
    await h.run(endReferrer({ id: "kunal-parikh", ended: false, by: aryan, now: at(4) }));
  });

  test("the first visit: name, card and welcome are kept, and the welcome only counts the first time", async () => {
    const viewer = { email: "kunal@friend.test", name: "Kunal Parikh", projectIds: [], referrerId: "kunal-parikh" };
    const fresh = await meOf(db, viewer);
    assert.deepEqual([fresh.name, fresh.role, fresh.welcomedIso, fresh.picked, fresh.photo], ["Kunal", "Referrer", null, false, null]);
    assert.deepEqual(await savePerson(db, viewer.email, { name: "  " }, viewer.name), { ok: false, message: "Your name can't be empty." });
    assert.deepEqual(await savePerson(db, viewer.email, { pass: "heat" }, viewer.name), { ok: false, message: "That isn't one of our cards." });
    await savePerson(db, viewer.email, { name: "Kunal  P.", pass: "rain" }, viewer.name, at(10));
    await welcome(db, viewer.email, viewer.name, at(20));
    await welcome(db, viewer.email, viewer.name, at(99));
    const done = await meOf(db, viewer);
    assert.deepEqual([done.fullName, done.style, done.picked, done.welcomedIso], ["Kunal P.", "rain", true, at(20).toISOString()]);
  });

  test("an invite: the referrer's rules, the crew's yes with its email, Undo, and a no only the referrer sees", async () => {
    const ask = (email: string, name = "Ananya Iyer", s = 30) => outcome(askInvite({ referrerId: "kunal-parikh", name, email, note: "Ran the design team at my last company", now: at(s) }));
    assert.equal(await ask("kunal@friend.test"), "That's your own address.");
    assert.equal(await ask("not an email"), "That doesn't look like an email.");
    assert.equal(await ask("Ananya@IyerDesign.test"), "done");
    assert.equal(await ask("ananya@iyerdesign.test"), "You've invited them already. Our crew will answer soon.");
    assert.equal(await ask("priya@lumen.test", "Priya"), "done", "the referrer is never told the address is a client's");
    assert.equal(await ask("three@friend.test", "Three"), "done");
    assert.equal(await ask("four@friend.test", "Four"), "You have 3 invites waiting for our crew. Invite more once they've answered.");

    const waiting = await readWaitingInvites(db);
    const ananya = waiting.find((i) => i.email === "ananya@iyerdesign.test");
    assert.ok(ananya);
    assert.deepEqual([ananya.by.name, ananya.known], ["Kunal Parikh", null]);
    assert.match(waiting.find((i) => i.email === "priya@lumen.test")?.known ?? "", /referrer already/);

    // yes, then Undo within its 10 seconds: nothing is left of it
    assert.equal(await outcome(answerInvite({ id: ananya.id, answer: "yes", by: aryan, now: at(40) })), "done");
    const [made] = await db.select().from(referrer).where(eq(referrer.email, "ananya@iyerdesign.test"));
    assert.deepEqual([made?.id, made?.takes, made?.note], ["ananya-iyer", "upi", "Invited by Kunal Parikh"]);
    assert.equal(await outcome(answerInvite({ id: ananya.id, answer: "no", by: aryan, now: at(41) })), "Someone in the crew has answered it already.");
    assert.equal(await outcome(undoInviteAnswer({ id: ananya.id, by: aryan, now: at(45) })), "done");
    assert.equal((await db.select().from(referrer).where(eq(referrer.email, "ananya@iyerdesign.test"))).length, 0);
    assert.equal((await db.select().from(outbox).where(eq(outbox.kind, "referral-invite"))).length, 0);

    // yes again, and the email goes 10 seconds later, with her link
    assert.equal(await outcome(answerInvite({ id: ananya.id, answer: "yes", by: aryan, now: at(50) })), "done");
    await h.run(drain(handlers, { now: () => at(61) }));
    const mail = h.sent.find((s) => s.to.includes("ananya@iyerdesign.test"));
    assert.ok(mail, "she was emailed");
    assert.equal(mail.subject, "Kunal invited you to refer people to Blank");
    assert.match(mail.text, /blankinterfaces\.com\s*\/r\/ananya-iyer/);
    assert.equal(await outcome(undoInviteAnswer({ id: ananya.id, by: aryan, now: at(62) })), "The email has gone already.");
    assert.equal((await whoIs(db, "ananya@iyerdesign.test"))?.kind, "client", "she can sign in now");

    // no thanks: the referrer sees it, nobody is emailed
    const three = waiting.find((i) => i.email === "three@friend.test");
    assert.ok(three);
    const before = h.sent.length;
    assert.equal(await outcome(answerInvite({ id: three.id, answer: "no", by: aryan, now: at(70) })), "done");
    await h.run(drain(handlers, { now: () => at(100) }));
    assert.equal(h.sent.length, before);
    const seen = await readInvitesBy(db, "kunal-parikh", at(100));
    assert.deepEqual(
      seen.map((i) => [i.name, i.answer]),
      [
        ["Three", "no"],
        ["Priya", null],
        ["Ananya Iyer", "yes"],
      ],
    );
    assert.equal((await db.select().from(referralInvite)).length, 3);
  });
});
