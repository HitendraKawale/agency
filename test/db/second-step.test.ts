// GitHub sign-in and the authenticator app on a real Postgres, mostly from the side of someone trying to get round them.
// GitHub itself is stood in for at `fetch`; everything else is as the server builds it (lib/auth/auth.ts).
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { count, eq, like, notLike } from "drizzle-orm";
import { makeAuth, type Auth } from "@/lib/auth/auth";
import { UNUSED_CODE_PATHS } from "@/lib/auth/email-code";
import { clearApp, confirmApp, startApp, stopApp } from "@/lib/auth/security";
import type { Database } from "@/lib/db/db";
import { authAccount, authRateLimit, authSession, authTwoFactor, authUser, authVerification, crew } from "@/lib/db/schema";
import { startHarness } from "./harness";

const BASE = "http://localhost:3000";
const realFetch = globalThis.fetch;

/** A browser: it keeps cookies, and drops the ones it is told to. */
class Browser {
  jar = new Map<string, string>();
  constructor(private auth: Auth) {}
  headers = () => new Headers({ cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join("; "), origin: BASE });
  keep(headers: Headers) {
    for (const c of headers.getSetCookie()) {
      const [pair = "", ...attrs] = c.split(";");
      const [k = "", v = ""] = [pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1)];
      if (v === "" || attrs.some((a) => /max-age=0$/i.test(a.trim()))) this.jar.delete(k);
      else this.jar.set(k, v);
    }
  }
  async go(path: string, body?: unknown) {
    const headers = this.headers();
    if (body) headers.set("content-type", "application/json");
    const res = await this.auth.handler(new Request(new URL(path, BASE), { method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined }));
    this.keep(res.headers);
    return res;
  }
  who = async () => (await this.auth.api.getSession({ headers: this.headers() }))?.user.email ?? null;
}

describe("GitHub and the authenticator app", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let db: Database;
  let auth: Auth;
  let link = "";
  /** the codes emailed so far */
  const codes: { to: string; given: string }[] = [];
  let secret: Uint8Array = new Uint8Array();
  let recovery: string[] = [];
  /** who is signed in at "GitHub" */
  let github = { id: 1, login: "aryan-gh", name: "Aryan", email: "personal@gh.test" };

  const codeNow = () => totp(secret);
  const wrongCode = () => ((Number(codeNow()) + 1234) % 1_000_000).toString().padStart(6, "0");
  const byEmail = async (b: Browser, email = "aryan@blank.test", callbackURL = "/admin/pipeline?peek=x") => {
    await auth.api.signInMagicLink({ body: { email, callbackURL }, headers: new Headers() });
    return b.go(link);
  };
  const byGithub = async (b: Browser) => {
    const res = await b.go("/api/auth/sign-in/social", { provider: "github", callbackURL: "/admin", errorCallbackURL: "/sign-in?via=github" });
    const { url } = (await res.json()) as { url: string };
    return b.go(`/api/auth/callback/github?code=abc&state=${new URL(url).searchParams.get("state")}`);
  };
  const linkGithub = async (b: Browser) => {
    const { headers, response } = await auth.api.linkSocialAccount({ body: { provider: "github", callbackURL: "/admin/settings" }, headers: b.headers(), returnHeaders: true });
    b.keep(headers);
    return b.go(`/api/auth/callback/github?code=abc&state=${new URL(response.url ?? "").searchParams.get("state")}`);
  };
  const calm = () => db.delete(authRateLimit);

  before(async () => {
    h = await startHarness();
    db = await h.db();
    await db.update(crew).set({ email: "aryan@blank.test" }).where(eq(crew.id, "aryan"));
    await db.update(crew).set({ email: "mayank@blank.test" }).where(eq(crew.id, "mayank"));
    auth = makeAuth({ db, secret: "a-test-secret-that-is-long-enough-123", baseURL: BASE, log: () => {}, github: { clientId: "id", clientSecret: "shh" }, sendLink: async (_, url) => void (link = url), sendCode: async (to, given) => void codes.push({ to, given }) });
    globalThis.fetch = async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.startsWith("https://github.com/login/oauth/access_token")) return Response.json({ access_token: "gh-token", token_type: "bearer", scope: "read:user,user:email" });
      if (url === "https://api.github.com/user") return Response.json({ ...github, avatar_url: "" });
      if (url === "https://api.github.com/user/emails") return Response.json([{ email: github.email, primary: true, verified: true }]);
      return realFetch(input, init);
    };
  });
  after(async () => {
    globalThis.fetch = realFetch;
    await h?.stop();
  });

  test("a GitHub account nobody linked gets nothing, even with a crew member's own address on it", async () => {
    await byEmail(new Browser(auth));
    const [before] = await db.select({ n: count() }).from(authUser);
    for (const email of ["stranger@gh.test", "aryan@blank.test", "mayank@blank.test"]) {
      github = { ...github, id: 99, email };
      const b = new Browser(auth);
      const res = await byGithub(b);
      assert.match(res.headers.get("location") ?? "", /\/sign-in\?via=github&error=/, email);
      assert.equal(await b.who(), null, email);
    }
    const [now] = await db.select({ n: count() }).from(authUser);
    assert.deepEqual([now?.n, await db.select().from(authAccount)], [before?.n, []]);
  });

  test("linked from Settings, it signs that person in, whatever its own address is", async () => {
    github = { id: 1, login: "aryan-gh", name: "Aryan", email: "personal@gh.test" };
    const b = new Browser(auth);
    await byEmail(b);
    assert.equal((await linkGithub(b)).headers.get("location"), "/admin/settings");
    const fresh = new Browser(auth);
    assert.match((await byGithub(fresh)).headers.get("location") ?? "", /\/admin$/);
    assert.equal(await fresh.who(), "aryan@blank.test");
    const [account] = await db.select().from(authAccount);
    assert.ok(account && account.accountId === "1" && !account.accessToken?.includes("gh-token"), "the token is encrypted");
  });

  test("one GitHub account can't be linked to two people", async () => {
    const b = new Browser(auth);
    await calm();
    await byEmail(b, "mayank@blank.test");
    assert.match((await linkGithub(b)).headers.get("location") ?? "", /error=/);
  });

  test("the app is off until a first code, and turning it on signs out the other browsers", async () => {
    await calm();
    const [mine, other] = [new Browser(auth), new Browser(auth)];
    await byEmail(mine);
    await byEmail(other);
    const started = await startApp(auth, mine.headers());
    secret = base32(new URL(started?.uri ?? "").searchParams.get("secret") ?? "");
    recovery = started?.recovery ?? [];
    assert.equal(recovery.length, 10);
    const early = new Browser(auth);
    await byEmail(early);
    assert.equal(await early.who(), "aryan@blank.test", "not confirmed yet, so nobody is asked");
    assert.equal(await confirmApp(auth, db, mine.headers(), wrongCode()), "wrong");
    assert.equal(await confirmApp(auth, db, mine.headers(), codeNow()), "ok");
    assert.equal(await other.who(), null);
    assert.equal(await early.who(), null);
  });

  test("after that the emailed link and GitHub both stop at the code, with no session at all", async () => {
    for (const way of [byEmail, byGithub]) {
      await calm();
      const b = new Browser(auth);
      const res = await way(b);
      assert.match(res.headers.get("location") ?? "", /^http:\/\/localhost:3000\/sign-in\/code\?next=%2Fadmin/);
      assert.equal(await b.who(), null, way.name);
      const [rows] = await db.select({ n: count() }).from(authSession).innerJoin(authUser, eq(authUser.id, authSession.userId)).where(eq(authUser.email, "aryan@blank.test"));
      const live = rows?.n;
      assert.equal((await b.go("/api/auth/two-factor/verify-totp", { code: wrongCode() })).status, 401);
      assert.equal(await b.who(), null);
      assert.equal((await b.go("/api/auth/two-factor/verify-totp", { code: codeNow() })).status, 200);
      assert.equal(await b.who(), "aryan@blank.test");
      const [after] = await db.select({ n: count() }).from(authSession).innerJoin(authUser, eq(authUser.id, authSession.userId)).where(eq(authUser.email, "aryan@blank.test"));
      assert.equal(after?.n, (live ?? 0) + 1);
    }
  });

  test("the session cookie taken from the answer before the code is worthless", async () => {
    await calm();
    await auth.api.signInMagicLink({ body: { email: "aryan@blank.test", callbackURL: "/admin" }, headers: new Headers() });
    const res = await auth.handler(new Request(link));
    for (const c of res.headers.getSetCookie()) assert.equal(await auth.api.getSession({ headers: new Headers({ cookie: c.split(";")[0] ?? "" }) }), null, c.split("=")[0]);
  });

  /* ---- the code by email ---- */

  const askCode = async (b: Browser, email: string, type = "sign-in") => {
    codes.length = 0;
    return b.go("/api/auth/email-otp/send-verification-otp", { email, type });
  };
  const giveCode = (b: Browser, email: string, otp: string | undefined, query = "") => b.go(`/api/auth/sign-in/email-otp${query}`, { email, otp });
  const not = (code: string | undefined) => ((Number(code) + 1) % 1_000_000).toString().padStart(6, "0");

  test("an emailed code signs that address in, once", async () => {
    await calm();
    const b = new Browser(auth);
    assert.equal((await askCode(b, " Mayank@Blank.test".trim())).status, 200);
    assert.deepEqual([codes.length, codes[0]?.to, /^\d{6}$/.test(codes[0]?.given ?? "")], [1, "mayank@blank.test", true]);
    const kept = JSON.stringify(await db.select().from(authVerification));
    assert.ok(!kept.includes(codes[0]?.given ?? "?"), "the code itself is not in the database");
    assert.equal((await giveCode(b, "mayank@blank.test", codes[0]?.given)).status, 200);
    assert.equal(await b.who(), "mayank@blank.test");
    const second = new Browser(auth);
    assert.equal((await giveCode(second, "mayank@blank.test", codes[0]?.given)).status, 400);
    assert.equal(await second.who(), null);
  });

  test("a stranger is told the same and sent nothing", async () => {
    await calm();
    const b = new Browser(auth);
    const crewAnswer = await askCode(b, "mayank@blank.test");
    const strangers = await askCode(b, "stranger@else.test");
    assert.deepEqual([strangers.status, await strangers.text()], [crewAnswer.status, await crewAnswer.text()]);
    assert.equal(codes.length, 0);
    const wrong = await giveCode(b, "stranger@else.test", "123456");
    assert.deepEqual([wrong.status, await b.who()], [400, null]);
  });

  test("three wrong tries and the code is dead, though it was the right one", async () => {
    await calm();
    const b = new Browser(auth);
    await askCode(b, "mayank@blank.test");
    const right = codes[0]?.given;
    for (let i = 0; i < 3; i++) {
      await calm();
      assert.equal((await giveCode(b, "mayank@blank.test", not(right))).status, 400);
    }
    await calm();
    assert.notEqual((await giveCode(b, "mayank@blank.test", right)).status, 200);
    assert.equal(await b.who(), null);
  });

  test("codes for one address run out, wherever they are asked for from, and nobody else's do", async () => {
    await calm();
    const perIp = () => db.delete(authRateLimit).where(notLike(authRateLimit.key, "email-code:%"));
    for (const email of ["mayank@blank.test", "stranger@else.test"]) {
      for (let i = 0; i < 7; i++) {
        await perIp();
        assert.equal((await askCode(new Browser(auth), i % 2 ? email.toUpperCase() : email)).status, 200, `${email} ${i}`);
      }
      await perIp();
      const res = await askCode(new Browser(auth), email);
      assert.deepEqual([res.status, ((await res.json()) as { code?: string }).code, codes.length], [429, "TOO_MANY_CODES", 0]);
    }
    await perIp();
    assert.equal((await askCode(new Browser(auth), "aryan@blank.test")).status, 200);
    await db.update(authRateLimit).set({ lastRequest: Date.now() - 61 * 60 * 1000 }).where(like(authRateLimit.key, "email-code:%"));
    await perIp();
    assert.equal((await askCode(new Browser(auth), "mayank@blank.test")).status, 200, "an hour later");
  });

  test("someone with the app is asked for its code after the emailed one, with no session in between", async () => {
    await calm();
    const b = new Browser(auth);
    await askCode(b, "aryan@blank.test");
    const res = await giveCode(b, "aryan@blank.test", codes[0]?.given);
    assert.deepEqual([res.status, await res.json()], [200, { appCode: true }]);
    assert.equal(await b.who(), null);
    for (const c of res.headers.getSetCookie()) assert.equal(await auth.api.getSession({ headers: new Headers({ cookie: c.split(";")[0] ?? "" }) }), null, c.split("=")[0]);
    assert.equal((await b.go("/api/auth/two-factor/verify-totp", { code: codeNow() })).status, 200);
    assert.equal(await b.who(), "aryan@blank.test");
  });

  test("the code is for signing in and nothing else", async () => {
    await calm();
    const b = new Browser(auth);
    for (const type of ["email-verification", "forget-password", "change-email"]) assert.equal((await askCode(b, "mayank@blank.test", type)).status, 400, type);
    assert.equal(codes.length, 0);
    for (const path of UNUSED_CODE_PATHS) {
      await calm();
      assert.equal((await b.go(`/api/auth${path}`, { email: "mayank@blank.test", otp: "123456", type: "sign-in", password: "x", newEmail: "y@else.test" })).status, 404, path);
    }
  });

  test("a recovery code works once", async () => {
    for (const [status, who] of [[200, "aryan@blank.test"], [401, null]] as const) {
      await calm();
      const b = new Browser(auth);
      await byEmail(b);
      assert.equal((await b.go("/api/auth/two-factor/verify-backup-code", { code: recovery[0] })).status, status);
      assert.equal(await b.who(), who);
    }
  });

  test("five wrong codes end that sign-in", async () => {
    const b = new Browser(auth);
    await calm();
    await byEmail(b);
    const was = new Map(b.jar);
    for (let i = 0; i < 6; i++) {
      await calm();
      await b.go("/api/auth/two-factor/verify-totp", { code: wrongCode() });
      b.jar = new Map(was); // someone who puts the cookie back
    }
    await calm();
    assert.notEqual((await b.go("/api/auth/two-factor/verify-totp", { code: codeNow() })).status, 200);
    assert.equal(await b.who(), null);
    await db.update(authTwoFactor).set({ failedVerificationCount: 0, lockedUntil: null });
  });

  test("the browser can't turn it off, read the secret or link an account by calling the API", async () => {
    await calm();
    const b = new Browser(auth);
    await byEmail(b);
    await b.go("/api/auth/two-factor/verify-totp", { code: codeNow() });
    assert.equal(await b.who(), "aryan@blank.test");
    for (const path of ["two-factor/disable", "two-factor/enable", "two-factor/get-totp-uri", "two-factor/generate-backup-codes", "link-social", "unlink-account", "get-access-token"]) {
      assert.equal((await b.go(`/api/auth/${path}`, { provider: "github", providerId: "github" })).status, 404, path);
      assert.equal((await b.go(`/api/auth/${path}/`, { provider: "github", providerId: "github" })).status, 404, `${path}/`);
    }
  });

  test("a browser that is signed in can't guess codes where nobody counts them", async () => {
    await calm();
    const b = new Browser(auth);
    await byEmail(b);
    await b.go("/api/auth/two-factor/verify-totp", { code: codeNow() });
    assert.equal(await b.who(), "aryan@blank.test");
    await calm();
    for (const [path, code] of [["verify-totp", codeNow()], ["verify-backup-code", recovery[2]]]) assert.equal((await b.go(`/api/auth/two-factor/${path}`, { code })).status, 403, path);
  });

  test("turning it off takes a code, and guessing locks it", async () => {
    await calm();
    const b = new Browser(auth);
    await byEmail(b);
    await b.go("/api/auth/two-factor/verify-totp", { code: codeNow() });
    const tries = [];
    for (let i = 0; i < 11; i++) tries.push(await stopApp(auth, db, b.headers(), wrongCode()));
    assert.deepEqual(tries, [...Array(10).fill("wrong"), "locked"]);
    assert.equal(await stopApp(auth, db, b.headers(), codeNow()), "locked", "even the right code waits");
    await db.update(authTwoFactor).set({ failedVerificationCount: 0, lockedUntil: null });
    assert.equal(await stopApp(auth, db, b.headers(), recovery[1] ?? ""), "ok", "a recovery code will do, for a lost phone");
    const next = new Browser(auth);
    await calm();
    await byEmail(next);
    assert.equal(await next.who(), "aryan@blank.test");
  });

  test("clearing it by hand lets someone who lost everything back in", async () => {
    await calm();
    const b = new Browser(auth);
    await byEmail(b);
    const started = await startApp(auth, b.headers());
    secret = base32(new URL(started?.uri ?? "").searchParams.get("secret") ?? "");
    assert.equal(await confirmApp(auth, db, b.headers(), codeNow()), "ok");
    const [user] = await db.select().from(authUser).where(eq(authUser.email, "aryan@blank.test"));
    await clearApp(db, user?.id ?? "");
    await calm();
    const next = new Browser(auth);
    await byEmail(next);
    assert.equal(await next.who(), "aryan@blank.test");
  });
});

function base32(text: string): Uint8Array {
  const bits = [...text.replace(/=+$/, "")].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c.toUpperCase()).toString(2).padStart(5, "0")).join("");
  return Uint8Array.from(bits.match(/.{8}/g) ?? [], (b) => parseInt(b, 2));
}

/** The code an authenticator app shows now (RFC 6238), worked out here so the test doesn't trust the library with itself. */
function totp(key: Uint8Array): string {
  const step = Buffer.alloc(8);
  step.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const mac = createHmac("sha1", key).update(step).digest();
  return ((mac.readUInt32BE((mac.at(-1) ?? 0) & 15) & 0x7fffffff) % 1_000_000).toString().padStart(6, "0");
}
