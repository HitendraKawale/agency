// Joining the crew on a real Postgres: the invite, the pass and the emailed link, and every way in that must stay shut.
// Run: `pnpm test:db` (needs Docker).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { crewByEmail, makeAuth, whoIs, type Auth } from "@/lib/auth/auth";
import { claimInvite, createInvite, findInvite, passOf, pendingInvites, revokeInvite } from "@/lib/crew/invites";
import type { Database } from "@/lib/db/db";
import { authUser, client, crew, crewInvite, project } from "@/lib/db/schema";
import { startHarness } from "./harness";

describe("crew invites", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let db: Database;
  let auth: Auth;
  const links: { email: string; url: string; joining: boolean }[] = [];
  const ask = (email: string, callbackURL = "/join/welcome") => auth.api.signInMagicLink({ body: { email, callbackURL }, headers: new Headers() });
  const open = (url = "") => auth.handler(new Request(url));
  const signedIn = (res: Response) => res.headers.getSetCookie().length > 0;

  before(async () => {
    h = await startHarness();
    db = await h.db();
    await db.update(crew).set({ email: "aryan@blank.test" }).where(eq(crew.id, "aryan"));
    auth = makeAuth({ db, secret: "a-test-secret-that-is-long-enough-123", sendCode: async () => {}, baseURL: "http://localhost:3000", log: () => {}, sendLink: async (email, url, joining) => void links.push({ email, url, joining }) });
  });
  after(async () => {
    await h?.stop();
  });

  test("invite, claim, open the emailed link: crew, with the name on the pass, once", async () => {
    const { token } = await createInvite(db, "aryan", "  Growth\n");
    const [stored] = await db.select().from(crewInvite);
    assert.ok(!JSON.stringify(stored).includes(token), "the token itself is never stored");
    assert.deepEqual((await findInvite(db, token))?.invitedBy, "Aryan");

    assert.equal(await claimInvite(db, token, { name: " Siddhi   Donode ", email: "Siddhi@New.test", title: "Growth", city: "Mumbai", pass: "adam" }), "claimed");
    assert.equal(await crewByEmail(db, "siddhi@new.test"), undefined, "a claim alone makes nobody crew");

    await ask("siddhi@new.test");
    assert.equal(links.at(-1)?.joining, true);
    assert.ok(signedIn(await open(links.at(-1)?.url)));
    const member = await crewByEmail(db, "siddhi@new.test");
    assert.deepEqual({ id: member?.id, name: member?.name, initials: member?.initials, title: member?.title, city: member?.city, pass: member?.pass }, { id: "siddhi", name: "Siddhi Donode", initials: "SD", title: "Growth", city: "Mumbai", pass: "adam" });
    assert.equal((await passOf(db, "siddhi"))?.invitedBy, "Aryan");

    assert.equal(await findInvite(db, token), null, "the link is used up");
    assert.equal(await claimInvite(db, token, { name: "Second", email: "second@new.test" }), "closed");
    assert.equal((await pendingInvites(db)).length, 0);
    // signing in again later is an ordinary sign-in
    await ask("siddhi@new.test");
    assert.equal(links.at(-1)?.joining, false);
  });

  test("a corrected email: the first address's link gets nobody in, the second one works", async () => {
    const { token } = await createInvite(db, "aryan", "");
    await claimInvite(db, token, { name: "Janvi", email: "jnavi@typo.test" });
    await ask("jnavi@typo.test");
    const wrong = links.at(-1)?.url;
    await claimInvite(db, token, { name: "Janvi", email: "janvi@new.test" });
    assert.ok(!signedIn(await open(wrong)));
    assert.equal(await crewByEmail(db, "jnavi@typo.test"), undefined);
    assert.equal((await db.select().from(authUser).where(eq(authUser.email, "jnavi@typo.test"))).length, 0);
    await ask("janvi@new.test");
    assert.ok(signedIn(await open(links.at(-1)?.url)));
    assert.equal((await crewByEmail(db, "janvi@new.test"))?.id, "janvi");
  });

  test("run out, revoked, or sent by someone who has left: shut at every step, even after the email went out", async () => {
    const shut: Record<string, (id: number) => Promise<unknown>> = {
      expired: (id) => db.update(crewInvite).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(crewInvite.id, id)),
      revoked: (id) => revokeInvite(db, id),
      left: () => db.update(crew).set({ email: null }).where(eq(crew.id, "mayank")),
    };
    for (const [why, close] of Object.entries(shut)) {
      await db.update(crew).set({ email: "mayank@blank.test" }).where(eq(crew.id, "mayank"));
      const { token } = await createInvite(db, "mayank", "");
      const email = `${why}@new.test`;
      await claimInvite(db, token, { name: "Nope", email });
      await ask(email);
      const url = links.at(-1)?.url;
      const [invite] = await pendingInvites(db);
      await close(invite?.id ?? 0);
      assert.equal(await findInvite(db, token), null, why);
      assert.equal(await claimInvite(db, token, { name: "Nope", email }), "closed", why);
      const sent = links.length;
      await ask(email);
      assert.equal(links.length, sent, `${why}: no new link`);
      assert.ok(!signedIn(await open(url)), why);
      assert.equal(await crewByEmail(db, email), undefined, why);
    }
  });

  test("a made-up link, a blank name, a bad email and an address that is crew already are refused", async () => {
    assert.equal(await findInvite(db, "x".repeat(32)), null);
    const { token } = await createInvite(db, "aryan", "");
    assert.equal(await claimInvite(db, token, { name: " \n ", email: "a@b.test" }), "name");
    assert.equal(await claimInvite(db, token, { name: "\u200d", email: "a@b.test" }), "name");
    for (const email of ["a@b", "a..b@c.test", "a\u202eb@c.test"]) assert.equal(await claimInvite(db, token, { name: "A", email }), "email", email);
    await claimInvite(db, token, { name: "क्\u200dष", email: "a@b.test", pass: "<script>" });
    const [row] = await pendingInvites(db);
    assert.equal(row?.claimedName, "क्\u200dष", "a joiner inside a name stays");
    const [stored] = await db.select({ pass: crewInvite.claimedPass }).from(crewInvite).where(eq(crewInvite.id, row?.id ?? 0));
    assert.equal(stored?.pass, null, "only a card we draw is kept");
    assert.equal(await claimInvite(db, token, { name: "A", email: "ARYAN@blank.test" }), "crew");
    const sent = links.length;
    await ask("stranger@new.test");
    assert.equal(links.length, sent);
  });

  test("a client whose address someone wrote on an invite stays a client when they sign in", async () => {
    await db.insert(client).values({ id: "lumen", name: "Lumen", contactName: "Priya", contactEmail: "priya@lumen.test" });
    await db.insert(project).values({ id: "lumen", clientId: "lumen", name: "Lumen", summary: "Site", ball: "us", sourceLabel: "Call", dueOn: "2027-01-01", sharedAt: new Date() });
    const { token } = await createInvite(db, "aryan", "");
    assert.equal(await claimInvite(db, token, { name: "Not Priya", email: "priya@lumen.test" }), "claimed");
    await ask("priya@lumen.test", "/c");
    assert.equal(links.at(-1)?.joining, false, "an ordinary sign-in email");
    assert.ok(signedIn(await open(links.at(-1)?.url)));
    assert.equal((await whoIs(db, "priya@lumen.test"))?.kind, "client");
  });

  test("someone removed from the crew can't come back on a second invite they had filled in", async () => {
    const [a, b] = [await createInvite(db, "aryan", ""), await createInvite(db, "aryan", "")];
    for (const { token } of [a, b]) await claimInvite(db, token, { name: "Kiran", email: "kiran@new.test" });
    await ask("kiran@new.test");
    await open(links.at(-1)?.url);
    assert.equal((await crewByEmail(db, "kiran@new.test"))?.id, "kiran");
    await db.update(crew).set({ email: null }).where(eq(crew.id, "kiran"));
    const sent = links.length;
    await ask("kiran@new.test");
    assert.equal(links.length, sent);
    assert.equal(await claimInvite(db, a.token, { name: "Kiran", email: "kiran@new.test" }), "closed");
  });

  test("cancelling too late says so", async () => {
    const { token } = await createInvite(db, "aryan", "");
    const [invite] = await pendingInvites(db);
    await claimInvite(db, token, { name: "Late", email: "late@new.test" });
    await ask("late@new.test");
    await open(links.at(-1)?.url);
    assert.equal(await revokeInvite(db, invite?.id ?? 0), false);
  });

  test("eight people called Sam joining at once all get in", async () => {
    const urls: (string | undefined)[] = [];
    for (let i = 0; i < 8; i++) {
      const { token } = await createInvite(db, "aryan", "");
      await claimInvite(db, token, { name: "Sam", email: `sam${i}@new.test` });
      await ask(`sam${i}@new.test`);
      urls.push(links.at(-1)?.url);
    }
    assert.ok((await Promise.all(urls.map((u) => open(u)))).every(signedIn));
    assert.equal(new Set((await db.select().from(crew).where(eq(crew.name, "Sam"))).map((r) => r.id)).size, 8);
  });

  test("two people with the same first name, and one link opened twice at once", async () => {
    const a = await createInvite(db, "aryan", "");
    await claimInvite(db, a.token, { name: "Aryan Shah", email: "shah@new.test" });
    await ask("shah@new.test");
    await ask("shah@new.test");
    await Promise.all([open(links.at(-1)?.url), open(links.at(-2)?.url)]);
    const rows = await db.select().from(crew).where(eq(crew.email, "shah@new.test"));
    assert.deepEqual(rows.map((r) => r.id), ["aryan-2"]);
  });
});
