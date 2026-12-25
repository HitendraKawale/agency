// What an admin can do to the crew, and every way round it that must stay shut, on a real Postgres.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { and, eq, isNull } from "drizzle-orm";
import { crewByEmail, whoIs } from "@/lib/auth/auth";
import { acceptClaim, claimInvite, createInvite, findInvite } from "@/lib/crew/invites";
import { removePerson, resetSignIn, setAccess, setProfile, signOutEverywhere } from "@/lib/crew/people";
import type { Database } from "@/lib/db/db";
import { loadPipeline } from "@/lib/db/pipeline";
import { audit, authAccount, authPasskey, authSession, authTwoFactor, authUser, client, crew, message, project } from "@/lib/db/schema";
import { drain, enqueue } from "@/lib/jobs/outbox";
import { handlers } from "@/lib/jobs/tick";
import { editProject, type Editor } from "@/lib/projects/edit";
import { startHarness } from "./harness";

const aryan: Editor = { id: "aryan", name: "Aryan", initials: "AK" };
const hitendra: Editor = { id: "hitendra", name: "Hitendra", initials: "HK" };
const mayank: Editor = { id: "mayank", name: "Mayank", initials: "MK" };

describe("managing the crew", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let db: Database;
  const person = async (id: string) => (await db.select().from(crew).where(eq(crew.id, id)))[0];
  /** someone who has signed in, with a passkey, an authenticator app and two browsers */
  const signedIn = async (id: string) => {
    const user = `u-${id}`;
    await db.insert(authUser).values({ id: user, name: id, email: `${id}@blank.test`, twoFactorEnabled: true }).onConflictDoUpdate({ target: authUser.id, set: { twoFactorEnabled: true } });
    await db.insert(authTwoFactor).values({ id: `t-${id}`, userId: user, secret: "s", backupCodes: "b", verified: true }).onConflictDoNothing();
    await db.insert(authAccount).values({ id: `g-${id}`, accountId: id, providerId: "github", userId: user }).onConflictDoNothing();
    await db.insert(authPasskey).values({ id: `p-${id}`, userId: user, publicKey: "k", credentialID: `c-${id}`, counter: 0, deviceType: "multiDevice", backedUp: true }).onConflictDoNothing();
    for (const n of [1, 2]) await db.insert(authSession).values({ id: `s-${id}-${n}`, token: `t-${id}-${n}`, userId: user, expiresAt: new Date(Date.now() + 1e8) }).onConflictDoNothing();
    return user;
  };
  const sessions = async (user: string) => (await db.select().from(authSession).where(eq(authSession.userId, user))).length;

  before(async () => {
    h = await startHarness();
    db = await h.db();
    for (const id of ["aryan", "hitendra", "mayank"]) await db.update(crew).set({ email: `${id}@blank.test` }).where(eq(crew.id, id));
    await db.insert(client).values({ id: "lumen", name: "Lumen", contactName: "Priya" });
    for (const [id, closedAt] of [["one", null], ["two", null], ["old", new Date()]] as const) await db.insert(project).values({ id, clientId: "lumen", name: id, summary: "", ball: "us", sourceLabel: "Call", dueOn: "2026-12-30", ownerId: "mayank", closedAt });
  });
  after(async () => {
    await h?.stop();
  });

  test("the two founders start as admins, and everyone else can change projects", async () => {
    assert.deepEqual([(await person("aryan"))?.role, (await person("hitendra"))?.role, (await person("mayank"))?.role], ["admin", "admin", "member"]);
    assert.deepEqual((await person("mayank"))?.can, ["projects"]);
  });

  test("an admin sets what a member may do, once each, and it is on record", async () => {
    assert.equal(await setAccess(db, { by: aryan, id: "mayank", role: "member", can: ["money", "projects", "money"] }), "ok");
    assert.deepEqual((await person("mayank"))?.can, ["projects", "money"]);
    const [line] = await db.select().from(audit).where(and(eq(audit.action, "change access"), isNull(audit.projectId)));
    assert.deepEqual([line?.crewId, line?.after.crewId], ["aryan", "mayank"]);
    const who = await whoIs(db, "mayank@blank.test");
    assert.deepEqual(who?.kind === "crew" && who.member.can, ["projects", "money"]);
  });

  test("a member can't change anyone, and nobody can change or remove themselves", async () => {
    for (const [by, id] of [[mayank, "mayank"], [mayank, "aryan"], [aryan, "aryan"]] as const) {
      assert.equal(await setAccess(db, { by, id, role: "admin", can: [] }), "refused", `${by.id} on ${id}`);
      assert.equal(await removePerson(db, { by, id }), "refused");
      assert.equal(await resetSignIn(db, { by, id }), "refused");
      assert.equal(await signOutEverywhere(db, { by, id }), "refused");
    }
    assert.equal((await person("mayank"))?.role, "member");
  });

  test("an admin working from an old page is refused, so it can't give back what another just took away", async () => {
    const was = { role: "member", can: ["projects", "money"] } as const;
    assert.equal(await setAccess(db, { by: hitendra, id: "mayank", role: "member", can: ["projects"], was }), "ok");
    assert.equal(await setAccess(db, { by: aryan, id: "mayank", role: "member", can: ["projects", "clients", "money"], was }), "refused");
    assert.deepEqual((await person("mayank"))?.can, ["projects"]);
  });

  test("two admins demoting each other at once leave one", async () => {
    const results = await Promise.all([setAccess(db, { by: aryan, id: "hitendra", role: "member", can: [] }), setAccess(db, { by: hitendra, id: "aryan", role: "member", can: [] })]);
    assert.deepEqual(results.sort(), ["ok", "refused"]);
    const admins = await db.select({ id: crew.id }).from(crew).where(eq(crew.role, "admin"));
    assert.equal(admins.length, 1);
    await db.update(crew).set({ role: "admin" }).where(eq(crew.id, "aryan"));
    await db.update(crew).set({ role: "admin" }).where(eq(crew.id, "hitendra"));
  });

  test("signing out ends every browser and keeps the rest; a lost phone clears passkeys, GitHub and codes too", async () => {
    const user = await signedIn("mayank");
    assert.equal(await signOutEverywhere(db, { by: aryan, id: "mayank" }), "ok");
    assert.equal(await sessions(user), 0);
    assert.equal((await db.select().from(authPasskey)).length, 1);
    await signedIn("mayank");
    assert.equal(await resetSignIn(db, { by: aryan, id: "mayank" }), "ok");
    assert.equal((await db.select().from(authAccount)).length, 0, "a phone signed in to GitHub would get in");
    assert.deepEqual([await sessions(user), (await db.select().from(authPasskey)).length, (await db.select().from(authTwoFactor)).length, (await db.select().from(authUser).where(eq(authUser.id, user)))[0]?.twoFactorEnabled], [0, 0, 0, false]);
  });

  test("only an admin's invite works, and whoever joins gets what it says and no more", async () => {
    const mine = await createInvite(db, "aryan", "Research", ["money"]);
    await claimInvite(db, mine.token, { name: "Janvi", email: "janvi@blank.test" });
    await acceptClaim(db, "janvi@blank.test");
    const joined = await crewByEmail(db, "janvi@blank.test");
    assert.deepEqual([joined?.role, joined?.can], ["member", ["money"]]);
    assert.equal(await findInvite(db, (await createInvite(db, "mayank", "")).token), null, "a member's doesn't");
    const hers = await createInvite(db, "hitendra", "");
    await setAccess(db, { by: aryan, id: "hitendra", role: "member", can: [] });
    assert.equal(await findInvite(db, hers.token), null, "nor one from someone who isn't an admin any more");
    await db.update(crew).set({ role: "admin" }).where(eq(crew.id, "hitendra"));
  });

  test("a removed person is out at once, their open projects go back to nobody, and their name stays on what they did", async () => {
    const user = await signedIn("mayank");
    assert.equal(await removePerson(db, { by: aryan, id: "mayank" }), "ok");
    assert.deepEqual([await whoIs(db, "mayank@blank.test"), await sessions(user), (await db.select().from(authUser).where(eq(authUser.id, user))).length], [null, 0, 0]);
    const owners = Object.fromEntries((await db.select().from(project)).map((p) => [p.id, p.ownerId]));
    assert.deepEqual(owners, { one: null, two: null, old: "mayank" });
    assert.equal((await person("mayank"))?.name, "Mayank");
    assert.equal(await removePerson(db, { by: aryan, id: "mayank" }), "refused", "once");
    assert.equal(await setAccess(db, { by: aryan, id: "mayank", role: "admin", can: [] }), "refused", "and not back by the side door");
    assert.equal(await setProfile(db, "mayank", { name: "Ghost", title: "", city: "", pass: "black" }), "refused");
    const [p] = await db.select().from(project).where(eq(project.id, "one"));
    await assert.rejects(h.run(editProject({ projectId: "one", rev: p?.rev ?? 0, change: { kind: "owner", ownerId: "mayank" }, by: aryan })), "nothing can be given to them");
  });

  test("whatever still names them, they own nothing open and never sign in", async () => {
    const old = (await db.select().from(project).where(eq(project.id, "old")))[0];
    await h.run(editProject({ projectId: "old", rev: old?.rev ?? 0, change: { kind: "reopen" }, by: aryan }));
    const { rows } = await h.run(loadPipeline("2026-12-25"));
    assert.equal(rows.find((r) => r.id === "old")?.ownerId, null, "a project reopened after they left");
    await db.update(crew).set({ email: "ghost@blank.test" }).where(eq(crew.id, "mayank"));
    assert.equal(await whoIs(db, "ghost@blank.test"), null, "an address put back on a removed person");
    await db.update(crew).set({ email: null }).where(eq(crew.id, "mayank"));
  });

  test("a reply they wrote still goes, and its answer comes to an admin", async () => {
    await db.update(client).set({ contactEmail: "priya@lumen.test" }).where(eq(client.id, "lumen"));
    const [m] = await db.insert(message).values({ projectId: "one", crewId: "mayank", body: "On it." }).returning();
    await enqueue(db, { kind: "reply", key: `reply:${m?.id}`, payload: { messageId: m?.id } });
    assert.equal((await h.run(drain({ reply: handlers.reply }, { now: () => new Date(Date.now() + 1000) }))).done, 1);
    assert.deepEqual([h.sent.at(-1)?.to, h.sent.at(-1)?.reply_to], [["priya@lumen.test"], "aryan@blank.test"]);
  });

  test("they can come back on a new invite, as somebody new", async () => {
    const again = await createInvite(db, "aryan", "");
    await claimInvite(db, again.token, { name: "Mayank", email: "mayank@blank.test" });
    await acceptClaim(db, "mayank@blank.test");
    assert.equal((await crewByEmail(db, "mayank@blank.test"))?.id, "mayank-2");
  });

  test("your own card: tidied, and never without a name", async () => {
    assert.equal(await setProfile(db, "aryan", { name: "  Aryan \n K  ", title: " Design ", city: "", pass: "car" }), "ok");
    const me = await person("aryan");
    assert.deepEqual([me?.name, me?.initials, me?.title, me?.city, me?.pass, me?.role], ["Aryan K", "AK", "Design", null, "car", "admin"]);
    assert.equal(await setProfile(db, "aryan", { name: "   ", title: "", city: "", pass: "car" }), "refused");
  });
});
