// Passkeys on a real Postgres, with a passkey made in software below, so the signatures are real ones.
import assert from "node:assert/strict";
import { createHash, createHmac, generateKeyPairSync, randomBytes, sign, type KeyObject } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { makeAuth, type Auth } from "@/lib/auth/auth";
import { clearPasskeys, confirmApp, finishPasskey, removePasskey, startApp, startPasskey } from "@/lib/auth/security";
import type { Database } from "@/lib/db/db";
import { authPasskey, authRateLimit, authSession, authTwoFactor, authUser, crew } from "@/lib/db/schema";
import { startHarness } from "./harness";

const BASE = "https://www.blank.test";

class Browser {
  jar = new Map<string, string>();
  constructor(private auth: Auth) {}
  headers = () => new Headers({ cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join("; "), origin: BASE });
  keep(headers: Headers) {
    for (const c of headers.getSetCookie()) {
      const [pair = "", ...attrs] = c.split(";");
      const cut = pair.indexOf("=");
      const [k, v] = [pair.slice(0, cut), pair.slice(cut + 1)];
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

/** What a phone or laptop does. `verified` is whether it asked for a face, a fingerprint or a PIN. */
class Device {
  id = randomBytes(16);
  private key: KeyObject;
  private pub: KeyObject;
  constructor(
    private origin = BASE,
    private rp = "blank.test",
  ) {
    const pair = generateKeyPairSync("ec", { namedCurve: "P-256" });
    [this.key, this.pub] = [pair.privateKey, pair.publicKey];
  }
  private client = (type: string, challenge: string) => Buffer.from(JSON.stringify({ type, challenge, origin: this.origin, crossOrigin: false }));
  private data = (flags: number, rest = Buffer.alloc(0)) => Buffer.concat([createHash("sha256").update(this.rp).digest(), Buffer.from([flags]), Buffer.alloc(4), rest]);
  make(challenge: string, verified = true) {
    const { x = "", y = "" } = this.pub.export({ format: "jwk" });
    // COSE: an ES256 key on P-256
    const cose = Buffer.concat([Buffer.from("a5010203262001215820", "hex"), Buffer.from(x, "base64url"), Buffer.from("225820", "hex"), Buffer.from(y, "base64url")]);
    const auth = this.data(verified ? 0x45 : 0x41, Buffer.concat([Buffer.from("fbfc3007154e4ecc8c0b6e020557d7bd", "hex"), Buffer.from([0, 16]), this.id, cose]));
    const attestation = Buffer.concat([Buffer.from("a363666d74646e6f6e656761747453746d74a068617574684461746158", "hex"), Buffer.from([auth.length]), auth]);
    const id = this.id.toString("base64url");
    return { id, rawId: id, type: "public-key", clientExtensionResults: {}, response: { clientDataJSON: this.client("webauthn.create", challenge).toString("base64url"), attestationObject: attestation.toString("base64url"), transports: ["internal"] } };
  }
  answer(challenge: string, verified = true) {
    const client = this.client("webauthn.get", challenge);
    const auth = this.data(verified ? 0x05 : 0x01);
    const id = this.id.toString("base64url");
    const signature = sign("sha256", Buffer.concat([auth, createHash("sha256").update(client).digest()]), this.key);
    return { id, rawId: id, type: "public-key", clientExtensionResults: {}, response: { clientDataJSON: client.toString("base64url"), authenticatorData: auth.toString("base64url"), signature: signature.toString("base64url") } };
  }
}

describe("passkeys", () => {
  let h: Awaited<ReturnType<typeof startHarness>>;
  let db: Database;
  let auth: Auth;
  let link = "";
  let secret = "";
  const phone = new Device();

  const byEmail = async (email = "aryan@blank.test") => {
    await db.delete(authRateLimit);
    const b = new Browser(auth);
    await auth.api.signInMagicLink({ body: { email, callbackURL: "/admin" }, headers: new Headers() });
    await b.go(link);
    return b;
  };
  /** `startPasskey` as the route runs it, with the cookies it sets put in the browser. */
  const start = async (b: Browser, code: string | null = null) => {
    const real = auth.api.generatePasskeyRegistrationOptions;
    const watched = { ...auth, api: { ...auth.api, generatePasskeyRegistrationOptions: async (input: { headers: Headers }) => {
      const { headers, response } = await real({ ...input, returnHeaders: true });
      b.keep(headers);
      return response;
    } } } as unknown as Auth;
    return startPasskey(watched, db, b.headers(), code);
  };
  const add = async (b: Browser, device: Device, code: string | null = null, verified = true) => {
    const begun = await start(b, code);
    return "problem" in begun ? begun.problem : finishPasskey(auth, db, b.headers(), device.make(begun.options.challenge, verified));
  };
  const signIn = async (device: Device, verified = true, b = new Browser(auth)) => {
    await db.delete(authRateLimit);
    const { challenge } = (await (await b.go("/api/auth/passkey/generate-authenticate-options")).json()) as { challenge: string };
    const answer = device.answer(challenge, verified);
    const res = await b.go("/api/auth/passkey/verify-authentication", { response: answer });
    return { b, status: res.status, answer };
  };

  before(async () => {
    h = await startHarness();
    db = await h.db();
    await db.update(crew).set({ email: "aryan@blank.test" }).where(eq(crew.id, "aryan"));
    await db.update(crew).set({ email: "mayank@blank.test" }).where(eq(crew.id, "mayank"));
    auth = makeAuth({ db, secret: "a-test-secret-that-is-long-enough-123", sendCode: async () => {}, baseURL: BASE, log: () => {}, sendLink: async (_, url) => void (link = url) });
  });
  after(async () => {
    await h?.stop();
  });

  test("one added in Settings signs that person in, on its own", async () => {
    assert.equal(await add(await byEmail(), phone), true);
    const [row] = await db.select().from(authPasskey);
    assert.equal(row?.name, "Apple Passwords");
    const { b, status } = await signIn(phone);
    assert.equal(status, 200);
    assert.equal(await b.who(), "aryan@blank.test");
  });

  test("one nobody added, or that didn't check who is holding it, gets nothing", async () => {
    for (const [device, verified] of [[new Device(), true], [phone, false]] as const) {
      const { b, status } = await signIn(device, verified);
      assert.notEqual(status, 200);
      assert.equal(await b.who(), null);
    }
    assert.equal(await add(await byEmail(), new Device(), null, false), false, "nor can one be added without the check");
  });

  test("an answer made for another site, or used before, is refused", async () => {
    const copy = new Device("https://evil.blank.test");
    copy.id = phone.id;
    Object.assign(copy, { key: Reflect.get(phone, "key") });
    assert.notEqual((await signIn(copy)).status, 200);
    const { answer } = await signIn(phone);
    const thief = new Browser(auth);
    await thief.go("/api/auth/passkey/generate-authenticate-options");
    assert.notEqual((await thief.go("/api/auth/passkey/verify-authentication", { response: answer })).status, 200);
    assert.equal(await thief.who(), null);
  });

  test("the browser can't add or remove one by calling the API", async () => {
    const b = await byEmail();
    assert.equal((await b.go("/api/auth/passkey/generate-register-options")).status, 404);
    assert.equal((await b.go("/api/auth/passkey/list-user-passkeys")).status, 404);
    for (const path of ["verify-registration", "delete-passkey", "update-passkey"]) assert.equal((await b.go(`/api/auth/passkey/${path}`, { id: "x", response: {} })).status, 404, path);
  });

  test("not from a browser that signed in days ago", async () => {
    const b = await byEmail();
    await db.update(authSession).set({ createdAt: new Date(Date.now() - 25 * 60 * 60_000) });
    assert.equal(await add(b, new Device()), "stale");
  });

  test("with an authenticator app on, adding one takes a code and signing in with one doesn't", async () => {
    const b = await byEmail();
    secret = new URL((await startApp(auth, b.headers()))?.uri ?? "").searchParams.get("secret") ?? "";
    assert.equal(await confirmApp(auth, db, b.headers(), totp(secret)), "ok");
    // confirming replaces the session; get in with the passkey instead, which needs no code
    const { b: again } = await signIn(phone);
    assert.equal(await again.who(), "aryan@blank.test");
    const laptop = new Device();
    const jar = again.jar.size;
    assert.equal(await add(again, laptop), "code");
    assert.equal(await add(again, laptop, wrong(secret)), "wrong");
    assert.equal(again.jar.size, jar, "and no challenge is handed out until the code is right");
    assert.equal(await add(again, laptop, totp(secret)), true);
    assert.equal((await signIn(laptop)).status, 200);
    await db.delete(authTwoFactor);
    await db.update(authUser).set({ twoFactorEnabled: false });
  });

  test("you can remove your own and not someone else's, and a removed one stops working", async () => {
    const [row] = await db.select().from(authPasskey).where(eq(authPasskey.credentialID, phone.id.toString("base64url")));
    assert.equal(await removePasskey(auth, db, (await byEmail("mayank@blank.test")).headers(), row?.id ?? ""), false);
    assert.equal(await removePasskey(auth, db, (await byEmail()).headers(), row?.id ?? ""), true);
    assert.notEqual((await signIn(phone)).status, 200);
  });

  test("clearing them by hand signs that person out everywhere, and nobody else", async () => {
    const [mine, theirs] = [await byEmail(), await byEmail("mayank@blank.test")];
    const [user] = await db.select().from(authUser).where(eq(authUser.email, "aryan@blank.test"));
    assert.equal(await clearPasskeys(db, user?.id ?? ""), 1);
    assert.deepEqual([await mine.who(), await theirs.who()], [null, "mayank@blank.test"]);
  });
});

function totp(secret: string): string {
  const bits = [...secret.replace(/=+$/, "")].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c.toUpperCase()).toString(2).padStart(5, "0")).join("");
  const step = Buffer.alloc(8);
  step.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const mac = createHmac("sha1", Uint8Array.from(bits.match(/.{8}/g) ?? [], (b) => parseInt(b, 2))).update(step).digest();
  return ((mac.readUInt32BE((mac.at(-1) ?? 0) & 15) & 0x7fffffff) % 1_000_000).toString().padStart(6, "0");
}
const wrong = (secret: string) => ((Number(totp(secret)) + 1234) % 1_000_000).toString().padStart(6, "0");
