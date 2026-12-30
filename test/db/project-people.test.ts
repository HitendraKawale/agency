// People on a client's project, on a real Postgres (lib/projects/people.ts): the contact adds someone from /c, who is emailed a
// way in, signs in, sees only that project, is copied on its emails and can answer like the contact; taking them off locks them
// out. Also what a request from their address does. Run: `pnpm test:db`.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { and, eq } from "drizzle-orm";
import { Effect } from "effect";
import sharp from "sharp";
import type { Database, Db } from "@/lib/db/db";
import { loadPortalProject, sharedWith } from "@/lib/db/portal";
import { activity, audit, crew, outbox, project } from "@/lib/db/schema";
import { changeIcon } from "@/lib/icons/write";
import { replyToClient } from "@/lib/inbox/write";
import type { Mailer } from "@/lib/jobs/mail";
import { drain } from "@/lib/jobs/outbox";
import { handlers } from "@/lib/jobs/tick";
import type { Editor } from "@/lib/projects/edit";
import { addPerson, removePerson } from "@/lib/projects/people";
import { offersFor } from "@/lib/requests/choose";
import { saveRequest } from "@/lib/requests/save";
import { startHarness } from "./harness";

process.env.BETTER_AUTH_SECRET = "a secret for the test";
process.env.BETTER_AUTH_URL = "https://blank.test";

const aryan: Editor = { id: "aryan", name: "Aryan", initials: "AK" };
const T0 = new Date("2026-12-30T08:30:00Z");
const at = (s: number) => new Date(T0.getTime() + s * 1000);

describe("people on a client's project", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let db: Database;
  let visits = 0;
  let booking = "";
  let app = "";

  const ask = (name: string, email: string, details: string, when = T0) =>
    h.run(saveRequest(`visit-people-${String(++visits).padStart(4, "0")}`, { name, email, company: "Lumen Clinics", details }, { origin: "", country: "IN", lines: {} }, { at: when }));
  const failure = <A, E extends { _tag: string; reason?: string }>(e: Effect.Effect<A, E, Db | Mailer>) => h.run(e.pipe(Effect.as("ok"), Effect.catch((x: E) => Effect.succeed(x.reason ?? x._tag))));
  const send = (kinds: (keyof typeof handlers)[], now: Date) => h.run(drain(Object.fromEntries(kinds.map((k) => [k, handlers[k]])), { now: () => now }));
  const asClient = (id: string, email: string) => h.run(loadPortalProject(id, { kind: "client", email }, at(600)));

  before(async () => {
    h = await startHarness();
    db = await h.db();
    await db.update(crew).set({ email: "aryan@blank.test" }).where(eq(crew.id, "aryan"));
    booking = (await ask("Dr. Priya Shetty", "priya@lumen.in", "A booking site for three clinics", at(-86_400))).projectId;
    app = (await ask("Dr. Priya Shetty", "priya@lumen.in", "A patient app", at(-3_600))).projectId;
    await db.update(project).set({ sharedAt: at(-60), ownerId: "aryan" }).where(eq(project.id, booking));
    await db.update(project).set({ sharedAt: at(-60) }).where(eq(project.id, app));
  });
  after(async () => {
    await h?.stop();
  });

  test("the contact adds someone, who is emailed the project and a way in, at once", async () => {
    await h.run(addPerson({ projectId: booking, by: "Priya@Lumen.in", name: " Rahul  Mehta ", email: "Rahul@Lumen.in", now: at(0) }));
    const lines = await db.select().from(activity).where(eq(activity.projectId, booking));
    assert.ok(lines.some((l) => l.text === "Priya added Rahul Mehta to the project"));
    const [job] = await db.select().from(outbox).where(eq(outbox.kind, "added"));
    assert.equal(job?.payload.email, "rahul@lumen.in");
    const from = h.sent.length;
    await send(["added"], at(1));
    const mail = h.sent[from];
    assert.deepEqual([mail?.to, mail?.subject], [["rahul@lumen.in"], `Priya added you to ${(await db.select().from(project).where(eq(project.id, booking)))[0]?.name}`]);
    assert.match(mail?.text ?? "", /the same as Priya[\s\S]*Who's on it[\s\S]*Dr\. Priya Shetty[\s\S]*Rahul Mehta[\s\S]*You, from today[\s\S]*Aryan/);
    assert.match(mail?.text ?? "", new RegExp(`/c/${booking}`));
  });

  test("only the contact adds, once per address, never someone at Blank, and only on a shared project", async () => {
    assert.equal(await failure(addPerson({ projectId: booking, by: "rahul@lumen.in", name: "Asha", email: "asha@lumen.in", now: at(2) })), "Only the project's main contact can add people.");
    assert.equal(await failure(addPerson({ projectId: booking, by: "priya@lumen.in", name: "Rahul again", email: "rahul@lumen.in", now: at(2) })), "rahul@lumen.in is already on this project.");
    assert.equal(await failure(addPerson({ projectId: booking, by: "priya@lumen.in", name: "Priya", email: "PRIYA@lumen.in", now: at(2) })), "priya@lumen.in is already on this project.");
    assert.equal(await failure(addPerson({ projectId: booking, by: "priya@lumen.in", name: "Aryan", email: "aryan@blank.test", now: at(2) })), "That address is someone at Blank. They're on the project already.");
    assert.equal(await failure(addPerson({ projectId: booking, by: "priya@lumen.in", name: "Nobody", email: "not an address", now: at(2) })), "That doesn't look like an email address.");
    await db.update(project).set({ sharedAt: null }).where(eq(project.id, app));
    assert.equal(await failure(addPerson({ projectId: app, by: "priya@lumen.in", name: "Asha", email: "asha@lumen.in", now: at(2) })), "This project isn't shared with you.");
    await db.update(project).set({ sharedAt: at(-60) }).where(eq(project.id, app));
  });

  test("they sign in to the project they were added to and no other of the client's", async () => {
    assert.deepEqual((await sharedWith(db, "Rahul@lumen.in")).map((s) => [s.projectId, s.contactName]), [[booking, "Rahul Mehta"]]);
    assert.equal((await asClient(booking, "rahul@lumen.in"))?.id, booking);
    assert.equal(await asClient(app, "rahul@lumen.in"), null, "the patient app is Priya's, not his");
    assert.equal((await asClient(app, "priya@lumen.in"))?.id, app);
  });

  test("an email about the project copies them in, and they can answer the way the contact can", async () => {
    await h.run(replyToClient({ projectId: booking, body: "Here's where we are.", after: null, by: aryan, now: at(10) }));
    const from = h.sent.length;
    await send(["reply"], at(30));
    assert.deepEqual([h.sent[from]?.to, h.sent[from]?.cc], [["priya@lumen.in"], ["rahul@lumen.in"]]);
    const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#2b75dd" } }).png().toBuffer();
    assert.equal(await failure(changeIcon({ projectId: booking, by: { kind: "client", email: "rahul@lumen.in", name: "Rahul Mehta" }, change: { kind: "upload", bytes: png }, now: at(40) })), "ok");
    assert.equal(await failure(changeIcon({ projectId: app, by: { kind: "client", email: "rahul@lumen.in", name: "Rahul Mehta" }, change: { kind: "remove" }, now: at(40) })), "Only the people on this project can change its icon.");
    assert.ok((await db.select().from(activity).where(eq(activity.projectId, booking))).some((l) => l.text === "Rahul changed the icon"));
  });

  test("a request from their address joins the client, and offers only the projects they are on", async () => {
    const r = await ask("Rahul Mehta", "rahul@lumen.in", "Can the booking site take a second branch?", at(50));
    const [filed] = await db.select().from(project).where(eq(project.id, r.projectId));
    const [first] = await db.select().from(project).where(eq(project.id, booking));
    assert.equal(filed?.clientId, first?.clientId);
    assert.deepEqual((await offersFor(db, filed?.clientId ?? "", r.projectId, "rahul@lumen.in")).map((o) => o.id), [booking]);
    assert.deepEqual((await offersFor(db, filed?.clientId ?? "", r.projectId, "priya@lumen.in")).map((o) => o.id).sort(), [app, booking].sort());
  });

  test("taken off, they can't sign in from their next request; an email not sent yet isn't; the crew's removal is audited", async () => {
    assert.equal(await failure(removePerson({ projectId: booking, email: "rahul@lumen.in", by: { kind: "client", email: "rahul@lumen.in" }, now: at(60) })), "Only the project's main contact can take people off.");
    await h.run(removePerson({ projectId: booking, email: "rahul@lumen.in", by: { kind: "client", email: "priya@lumen.in" }, now: at(60) }));
    assert.deepEqual(await sharedWith(db, "rahul@lumen.in"), []);
    assert.equal(await asClient(booking, "rahul@lumen.in"), null);

    await h.run(addPerson({ projectId: booking, by: "priya@lumen.in", name: "Asha Rao", email: "asha@lumen.in", now: at(70) }));
    await h.run(removePerson({ projectId: booking, email: "asha@lumen.in", by: { kind: "crew", editor: aryan }, now: at(71) }));
    const from = h.sent.length;
    await send(["added"], at(72));
    assert.equal(h.sent.length, from, "taken off before it went");
    const [row] = await db.select().from(audit).where(and(eq(audit.projectId, booking), eq(audit.action, "person removed")));
    assert.deepEqual(row?.before, { email: "asha@lumen.in", name: "Asha Rao" });
    assert.equal(await failure(removePerson({ projectId: booking, email: "asha@lumen.in", by: { kind: "crew", editor: aryan }, now: at(73) })), "asha@lumen.in isn't on this project.");
  });
});
