// Crew sign-in on a real Postgres: who gets a link, what the link does, and when it stops working. Better
// Auth runs as the server builds it (lib/auth/auth.ts), with the email captured instead of sent.
// Run: `pnpm test:db` (needs Docker).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { count, eq } from "drizzle-orm";
import { crewByEmail, makeAuth, type Auth } from "@/lib/auth/auth";
import type { Database } from "@/lib/db/db";
import { authUser, authVerification, crew } from "@/lib/db/schema";
import { startHarness } from "./harness";

const BASE = "http://localhost:3000";

describe("crew sign-in", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let db: Database;
  let auth: Auth;
  /** every link "emailed", newest last */
  const links: { email: string; url: string }[] = [];

  const ask = (email: string) => auth.api.signInMagicLink({ body: { email, callbackURL: "/admin" }, headers: new Headers() });
  /** open a link the way a browser does; the answer is a redirect, with the session cookie when it worked */
  const open = (url: string) => auth.handler(new Request(url));
  const sessionFor = (res: Response) => auth.api.getSession({ headers: new Headers({ cookie: res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") }) });

  before(async () => {
    h = await startHarness();
    db = await h.db();
    await db.update(crew).set({ email: "aryan@blank.test" }).where(eq(crew.id, "aryan"));
    auth = makeAuth({ db, secret: "a-test-secret-that-is-long-enough-123", sendCode: async () => {}, baseURL: BASE, log: () => {}, sendLink: async (email, url) => void links.push({ email, url }) });
  });
  after(async () => {
    await h?.stop();
  });

  test("a crew address gets a link; any other address gets the same answer and nothing is sent", async () => {
    assert.deepEqual(await ask("aryan@blank.test"), { status: true });
    assert.deepEqual(await ask("someone@else.test"), { status: true });
    assert.deepEqual(
      links.map((l) => l.email),
      ["aryan@blank.test"],
    );
    assert.match(links[0]?.url ?? "", new RegExp(`^${BASE}/api/auth/magic-link/verify\\?token=`));
  });

  test("the link signs the crew member in, under their crew name, and works once", async () => {
    const url = links.at(-1)?.url ?? "";
    const res = await open(url);
    assert.equal(res.status, 302);
    assert.equal(res.headers.get("location"), `${BASE}/admin`);
    const session = await sessionFor(res);
    assert.equal(session?.user.email, "aryan@blank.test");
    assert.equal(session?.user.name, "Aryan");
    assert.equal((await crewByEmail(db, session?.user.email ?? ""))?.id, "aryan");

    const again = await open(url);
    assert.equal(again.headers.getSetCookie().length, 0, "a used link gives no session");
    assert.match(again.headers.get("location") ?? "", /error=/);
  });

  test("an address's case doesn't matter", async () => {
    await ask("ARYAN@Blank.test");
    assert.equal(links.at(-1)?.email, "ARYAN@Blank.test");
    assert.equal((await sessionFor(await open(links.at(-1)?.url ?? "")))?.user.email, "aryan@blank.test");
  });

  test("an expired link gives no session", async () => {
    await ask("aryan@blank.test");
    await db.update(authVerification).set({ expiresAt: new Date(Date.now() - 1000) });
    const res = await open(links.at(-1)?.url ?? "");
    assert.equal(res.headers.getSetCookie().length, 0);
    assert.match(res.headers.get("location") ?? "", /error=/);
  });

  test("someone taken off the crew after their link was sent gets no account, and no longer counts as crew", async () => {
    await db.update(crew).set({ email: "mayank@blank.test" }).where(eq(crew.id, "mayank"));
    await ask("mayank@blank.test");
    await db.update(crew).set({ email: null }).where(eq(crew.id, "mayank"));
    const res = await open(links.at(-1)?.url ?? "");
    assert.equal(res.headers.getSetCookie().length, 0);
    const [users] = await db.select({ n: count() }).from(authUser).where(eq(authUser.email, "mayank@blank.test"));
    assert.equal(users?.n, 0);
    assert.equal(await crewByEmail(db, "mayank@blank.test"), undefined);
  });
});
