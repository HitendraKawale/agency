// Turning the authenticator app on and off, and adding passkeys, for whoever's cookies are in `headers`. Better Auth holds the secret and checks
// the codes; this adds what it leaves out when there is no password: turning it off takes a code, wrong codes are
// counted for someone who is signed in too, and turning it on signs out every other browser.
import { getAuthenticatorName } from "@better-auth/passkey";
import { and, eq, gte, inArray, ne, sql } from "drizzle-orm";
import type { Database } from "@/lib/db/db";
import { authPasskey, authSession, authTwoFactor, authUser } from "@/lib/db/schema";
import type { Auth } from "./auth";

const WRONG_CODES = 10;
const LOCK_MINUTES = 15;

export type CodeResult = "ok" | "wrong" | "locked" | "failed";

const isApp = (code: string) => /^\d{6}$/.test(code);
/** A code as typed: spaces out, and "ab12c-de34f" kept as it is. */
export const tidyCode = (code: string) => code.replace(/\s/g, "");

/** Start: a secret for the app and ten recovery codes. Nothing changes at sign-in until `confirmApp`. */
export async function startApp(auth: Auth, headers: Headers): Promise<{ uri: string; recovery: string[] } | null> {
  const made = await auth.api.enableTwoFactor({ body: { method: "totp" }, headers }).catch(() => null);
  return made && made.method === "totp" ? { uri: made.totpURI, recovery: made.backupCodes } : null;
}

/** Check a code for someone signed in, counting the wrong ones towards the same lock sign-in uses. */
async function check(auth: Auth, db: Database, headers: Headers, userId: string, code: string): Promise<CodeResult> {
  const [row] = await db.select({ lockedUntil: authTwoFactor.lockedUntil }).from(authTwoFactor).where(eq(authTwoFactor.userId, userId));
  if (!row) return "failed";
  if (row.lockedUntil && row.lockedUntil > new Date()) return "locked";
  // counted before it is checked, so many tries at once can't slip past the limit
  const lock = new Date(Date.now() + LOCK_MINUTES * 60_000);
  const [tried] = await db
    .update(authTwoFactor)
    .set({ failedVerificationCount: sql`${authTwoFactor.failedVerificationCount} + 1` })
    .where(eq(authTwoFactor.userId, userId))
    .returning({ n: authTwoFactor.failedVerificationCount });
  if ((tried?.n ?? 0) > WRONG_CODES) {
    await db.update(authTwoFactor).set({ lockedUntil: lock, failedVerificationCount: 0 }).where(and(eq(authTwoFactor.userId, userId), gte(authTwoFactor.failedVerificationCount, WRONG_CODES)));
    return "locked";
  }
  const body = { code: tidyCode(code) };
  const right = await (isApp(body.code) ? auth.api.verifyTOTP({ body, headers }) : auth.api.verifyBackupCode({ body: { ...body, disableSession: true }, headers })).then(
    () => true,
    () => false,
  );
  if (!right) return "wrong";
  await db.update(authTwoFactor).set({ failedVerificationCount: 0, lockedUntil: null }).where(eq(authTwoFactor.userId, userId));
  return "ok";
}

/** The first code from the app: from here every sign-in asks for one. Other browsers are signed out, as they never gave one. */
export async function confirmApp(auth: Auth, db: Database, headers: Headers, code: string): Promise<CodeResult> {
  const session = await auth.api.getSession({ headers });
  if (!session || !isApp(tidyCode(code))) return session ? "wrong" : "failed";
  const others = await db
    .select({ id: authSession.id })
    .from(authSession)
    .where(and(eq(authSession.userId, session.user.id), ne(authSession.id, session.session.id)));
  const result = await check(auth, db, headers, session.user.id, code);
  if (result === "ok" && others.length) await db.delete(authSession).where(inArray(authSession.id, others.map((o) => o.id)));
  return result;
}

/** Turn it off, with a code from the app or a recovery code. */
export async function stopApp(auth: Auth, db: Database, headers: Headers, code: string): Promise<CodeResult> {
  const session = await auth.api.getSession({ headers });
  if (!session) return "failed";
  const result = await check(auth, db, headers, session.user.id, code);
  if (result !== "ok") return result;
  await clearApp(db, session.user.id);
  return "ok";
}

/** Take the app off an account without a code: after one was checked, or by hand for someone who lost everything. */
export async function clearApp(db: Database, userId: string) {
  await db.transaction(async (tx) => {
    await tx.delete(authTwoFactor).where(eq(authTwoFactor.userId, userId));
    await tx.update(authUser).set({ twoFactorEnabled: false }).where(eq(authUser.id, userId));
  });
}

const FRESH_MS = 24 * 60 * 60_000;

export type PasskeyStart<Options> = { options: Options } | { problem: Exclude<CodeResult, "ok"> | "code" | "stale" };

/**
 * What the browser needs to make a passkey. A passkey gets round the authenticator app, so someone who uses one gives a code
 * first; and nobody can add one from a browser that signed in more than a day ago.
 */
export async function startPasskey(auth: Auth, db: Database, headers: Headers, code: string | null) {
  type Options = Awaited<ReturnType<Auth["api"]["generatePasskeyRegistrationOptions"]>>;
  const problem = (p: Exclude<CodeResult, "ok"> | "code" | "stale"): PasskeyStart<Options> => ({ problem: p });
  const session = await auth.api.getSession({ headers });
  if (!session) return problem("failed");
  if (Date.now() - session.session.createdAt.getTime() >= FRESH_MS) return problem("stale");
  const [user] = await db.select({ app: authUser.twoFactorEnabled }).from(authUser).where(eq(authUser.id, session.user.id));
  if (user?.app) {
    if (!code) return problem("code");
    const result = await check(auth, db, headers, session.user.id, code);
    if (result !== "ok") return problem(result);
  }
  // only now: this also sets the cookie that `finishPasskey` needs
  return { options: await auth.api.generatePasskeyRegistrationOptions({ headers }) } satisfies PasskeyStart<Options>;
}

/** Keep the passkey the browser made, named after where it is kept. */
export async function finishPasskey(auth: Auth, db: Database, headers: Headers, response: unknown): Promise<boolean> {
  const made = await auth.api.verifyPasskeyRegistration({ body: { response }, headers }).catch(() => null);
  if (!made) return false;
  await db.update(authPasskey).set({ name: getAuthenticatorName(made.aaguid) ?? null }).where(eq(authPasskey.id, made.id));
  return true;
}

export async function removePasskey(auth: Auth, db: Database, headers: Headers, id: string): Promise<boolean> {
  const session = await auth.api.getSession({ headers });
  if (!session) return false;
  const gone = await db.delete(authPasskey).where(and(eq(authPasskey.id, id), eq(authPasskey.userId, session.user.id))).returning({ id: authPasskey.id });
  return gone.length > 0;
}

/** By hand, for a lost or stolen device: every passkey goes, and every browser is signed out. */
export async function clearPasskeys(db: Database, userId: string): Promise<number> {
  return db.transaction(async (tx) => {
    const gone = await tx.delete(authPasskey).where(eq(authPasskey.userId, userId)).returning({ id: authPasskey.id });
    await tx.delete(authSession).where(eq(authSession.userId, userId));
    return gone.length;
  });
}
