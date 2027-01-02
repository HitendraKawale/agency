// What someone who sends a request gets back, on a real Postgres: the first email with its day, the request's own page as the
// crew opens it, asks and answers, and what they add from it. Run: `pnpm test:db`.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { Effect } from "effect";
import { setAutomation } from "@/lib/automations";
import type { Database, Db } from "@/lib/db/db";
import { activity, crew, message, outbox, project, request } from "@/lib/db/schema";
import { loadInbox } from "@/lib/inbox/load";
import { replyToClient, setSpam } from "@/lib/inbox/write";
import type { Mailer } from "@/lib/jobs/mail";
import { drain } from "@/lib/jobs/outbox";
import { asName } from "@/lib/jobs/received";
import { handlers } from "@/lib/jobs/tick";
import { editProject, type Editor } from "@/lib/projects/edit";
import { addRequestTo } from "@/lib/requests/choose";
import { addToRequest, openRequest, readFollowed } from "@/lib/requests/follow";
import { chooseToken, followToken } from "@/lib/requests/link";
import { saveRequest } from "@/lib/requests/save";
import { startHarness } from "./harness";

process.env.BETTER_AUTH_SECRET = "a secret for the test";
process.env.BETTER_AUTH_URL = "https://blank.test";

const aryan: Editor = { id: "aryan", name: "Aryan", initials: "AK" };
// Wednesday 2 December 2026, 09:12 in India
const T0 = new Date("2026-12-02T03:42:00Z");
const at = (s: number) => new Date(T0.getTime() + s * 1000);
const DAY = 86_400;

describe("whoever sends a request knows where it is", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let db: Database;
  let visits = 0;
  let meera: { id: number; projectId: string };

  const ask = (name: string, email: string, company: string, details: string, when = T0, acknowledge = true) =>
    h.run(saveRequest(`visit-follow-${String(++visits).padStart(4, "0")}`, { name, email, company, details }, { origin: "", country: "IN", lines: {} }, { at: when, acknowledge }));
  const send = (now: Date) => h.run(drain({ received: handlers.received, choose: handlers.choose, reply: handlers.reply }, { now: () => now }));
  const page = (now: Date, id = meera.id) => readFollowed(db, followToken(id), now);
  const failure = <A, E extends { _tag: string; reason?: string }>(e: Effect.Effect<A, E, Db | Mailer>) =>
    h.run(e.pipe(Effect.as("ok"), Effect.catch((x: E) => Effect.succeed(x.reason ?? x._tag))));

  before(async () => {
    h = await startHarness();
    db = await h.db();
    await db.update(crew).set({ email: "aryan@blank.test", role: "admin" }).where(eq(crew.id, "aryan"));
  });
  after(async () => {
    await h?.stop();
  });

  test("the first email goes at once, with the day, the page's link and none of what was typed", async () => {
    meera = await ask("Meera Shah", "meera@saanvitextiles.in", "Saanvi Textiles", "An ordering portal for 40 stockists");
    assert.equal((await send(at(1))).done, 1);
    const mail = h.sent.at(-1);
    assert.equal(mail?.from, "Blank <requests@blankinterfaces.com>");
    assert.deepEqual([mail?.to, mail?.reply_to, mail?.subject], [["meera@saanvitextiles.in"], "aryan@blank.test", "We've got your request, Meera"]);
    assert.match(mail?.text ?? "", /by Thursday evening/);
    assert.match(mail?.text ?? "", /Thu 3 Dec/);
    assert.ok(mail?.text.includes(`https://blank.test/request/${followToken(meera.id)}`));
    assert.doesNotMatch(mail?.text ?? "", /stockists/);
  });

  test("the page says it is with us, then who opened it, and only the first of us counts", async () => {
    const fresh = await page(at(60));
    assert.deepEqual([fresh?.state, fresh?.first, fresh?.answerByIso, fresh?.reader], ["sent", "Meera", "2026-12-03", null]);
    await h.run(openRequest({ requestId: meera.id, crewId: "aryan", now: at(120) }));
    await h.run(openRequest({ requestId: meera.id, crewId: "hitendra", now: at(180) }));
    const read = await page(at(200));
    assert.deepEqual([read?.state, read?.reader?.first, read?.openedIso], ["reading", "Aryan", at(120).toISOString()]);
  });

  test("a question shows once it can't be undone, and the answer reaches the Inbox with a new day to answer by", async () => {
    await h.run(replyToClient({ projectId: meera.projectId, body: "Is your stock in Tally?", after: null, by: aryan, now: at(300) }));
    assert.equal((await page(at(305)))?.state, "reading", "still within the 10 seconds of Undo");
    await send(at(311));
    assert.ok(h.sent.at(-1)?.text.includes(`Open your request https://blank.test/request/${followToken(meera.id)}`), "the question can be answered from the page too");
    const asked = await page(at(311));
    assert.deepEqual([asked?.state, asked?.said.map((m) => m.body)], ["wrote", ["Is your stock in Tally?"]]);

    await h.run(addToRequest({ token: followToken(meera.id), body: "  Yes, exported every evening. ", now: at(DAY) }));
    const answered = await page(at(DAY + 1));
    assert.deepEqual([answered?.state, answered?.answerByIso, answered?.said.at(-1)?.body], ["answered", "2026-12-04", "Yes, exported every evening."]);
    assert.equal((await db.select().from(project).where(eq(project.id, meera.projectId)))[0]?.ball, "us");
    const item = (await h.run(loadInbox(at(DAY + 2)))).items.find((i) => i.stored?.projectId === meera.projectId);
    assert.deepEqual([item?.answered, item?.line], [false, "Yes, exported every evening."]);
    assert.ok((await db.select().from(activity).where(eq(activity.projectId, meera.projectId))).some((a) => a.text === "Meera answered"));
  });

  test("a bad link shows nothing; spam is never said; a closed request takes nothing more", async () => {
    assert.equal(await readFollowed(db, `${followToken(meera.id)}x`, at(DAY)), null);
    assert.equal(await readFollowed(db, chooseToken(meera.id, "meera@saanvitextiles.in", T0), at(DAY)), null, "another kind of link");
    assert.equal(await failure(addToRequest({ token: "f1.nope", body: "Hi", now: at(DAY) })), "This request isn't here any more. Reply to our email instead.");

    const junk = await ask("Rex", "rex@spam.example", "", "Buy followers");
    await h.run(setSpam({ requestId: junk.id, spam: true, by: aryan, now: at(1) }));
    assert.equal((await page(at(60), junk.id))?.state, "sent");
    const before = h.sent.length;
    await send(at(60));
    assert.equal(h.sent.length, before, "marked as spam before its email went, so none goes");

    const [p] = await db.select().from(project).where(eq(project.id, meera.projectId));
    await h.run(editProject({ projectId: meera.projectId, rev: p?.rev ?? 0, change: { kind: "close" }, by: aryan, now: at(2 * DAY) }));
    assert.equal((await page(at(2 * DAY)))?.state, "closed");
    assert.match(await failure(addToRequest({ token: followToken(meera.id), body: "Hi", now: at(2 * DAY) })), /closed/);
  });

  test("an address gets three a day at most, and an import or a request by hand gets none", async () => {
    for (let i = 0; i < 5; i++) await ask("Ira Sen", "ira@kiln.studio", "Kiln", `Shop, part ${i}`, at(3 * DAY + i));
    await send(at(3 * DAY + 10));
    assert.equal(h.sent.filter((m) => m.to[0] === "ira@kiln.studio").length, 3);
    const quiet = await ask("Old One", "old@import.in", "", "Saved long ago", at(0), false);
    assert.deepEqual((await db.select().from(outbox).where(eq(outbox.key, `received:${quiet.id}`))), []);
    assert.equal((await db.select().from(request).where(eq(request.id, quiet.id)))[0]?.answerBy, null);
  });

  test("a returning client gets the one that asks which project, and what they added goes along with the request", async () => {
    await h.run(setAutomation({ id: "returning", on: true, by: aryan, now: at(4 * DAY) }));
    const first = await ask("Priya Shetty", "priya@lumen.in", "Lumen", "A booking site", at(4 * DAY));
    const again = await ask("Priya Shetty", "priya@lumen.in", "Lumen", "Hindi on the booking flow", at(4 * DAY + 5));
    const keys = (await db.select().from(outbox)).map((j) => j.key);
    assert.ok(keys.includes(`received:${first.id}`) && keys.includes(`choose:${again.id}`));
    assert.ok(!keys.includes(`received:${again.id}`), "one email or the other");
    await h.run(addToRequest({ token: followToken(again.id), body: "For Kothrud first", now: at(4 * DAY + 10) }));
    await h.run(addRequestTo({ token: chooseToken(again.id, "priya@lumen.in", at(4 * DAY + 5)), projectId: first.projectId, now: at(4 * DAY + 20) }));
    const there = (await db.select().from(message).where(eq(message.projectId, first.projectId))).map((m) => m.body).sort();
    assert.deepEqual(there, ["For Kothrud first", "Hindi on the booking flow"]);
    assert.equal(await page(at(4 * DAY + 30), again.id), null, "the request is part of that project now");
  });
});

test("only what reads as a name is repeated in an email to an address we haven't met", () => {
  for (const ok of ["Meera", "Saanvi Textiles", "D'Souza & Sons", "Zoë", "राज", "St. Mary's"]) assert.equal(asName(ok, 40), ok);
  for (const no of ["", "http://x.co", "win.example.com", "Call 9876543210", "www prize", "a@b.co", "x".repeat(41)]) assert.equal(asName(no, 40), null, no);
});
