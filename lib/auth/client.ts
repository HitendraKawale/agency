// Sign-in calls from the browser, to Better Auth's endpoints (app/api/auth/[...all]/route.ts). Plain fetch:
// the form needs two calls, so Better Auth's client library isn't worth its weight here.

import { welcomePath } from "./link";

const post = (path: string, body: unknown) => fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
/** Better Auth's name for what went wrong. */
const codeOf = async (res: Response) => ((await res.json().catch(() => ({}))) as { code?: string }).code;

export type SendResult = "sent" | "limited" | "failed";

/** Ask for a sign-in link for finishing a crew invite, landing on `next`. Any other address gets the same "sent". */
export async function sendSignInLink(email: string, next: string): Promise<SendResult> {
  const res = await fetch("/api/auth/sign-in/magic-link", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, callbackURL: next, errorCallbackURL: `/sign-in?next=${encodeURIComponent(next)}` }),
  }).catch(() => null);
  if (!res) return "failed";
  if (res.status === 429) return "limited";
  return res.ok ? "sent" : "failed";
}

/** Ask for a code to sign in with. A crew or client address gets an email; any other address gets the same "sent". */
export async function sendEmailCode(email: string): Promise<SendResult | "often"> {
  const res = await post("/api/auth/email-otp/send-verification-otp", { email, type: "sign-in" });
  if (res?.status !== 429) return res?.ok ? "sent" : "failed";
  return (await codeOf(res)) === "TOO_MANY_CODES" ? "often" : "limited";
}

/** Sign in with that code. "app" when the one from their authenticator app comes next, at /sign-in/code. */
export async function signInWithCode(email: string, code: string): Promise<CodeAnswer | "app"> {
  const res = await post("/api/auth/sign-in/email-otp", { email, otp: code });
  if (!res) return "failed";
  if (res.ok) return ((await res.json().catch(() => null)) as { appCode?: boolean } | null)?.appCode ? "app" : "in";
  if (res.status === 429) return "limited";
  const why = await codeOf(res);
  if (why === "JOIN_REFUSED") return "refused";
  return why === "INVALID_OTP" ? "wrong" : why === "OTP_EXPIRED" || why === "TOO_MANY_ATTEMPTS" ? "over" : "failed";
}

/** End the session and go to /sign-in, to come back to `next` when it is given. */
export async function signOut(next?: string) {
  await fetch("/api/auth/sign-out", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).catch(() => null);
  window.location.assign(next ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in");
}

/** Go to GitHub to sign in. Only an account linked in Settings gets in; any other comes back to /sign-in with `via=github`. */
export async function signInWithGithub(next: string): Promise<"going" | "limited" | "failed"> {
  const res = await fetch("/api/auth/sign-in/social", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ provider: "github", callbackURL: welcomePath(next), errorCallbackURL: `/sign-in?via=github&next=${encodeURIComponent(next)}` }),
  }).catch(() => null);
  if (!res?.ok) return res?.status === 429 ? "limited" : "failed";
  const { url } = (await res.json()) as { url?: string };
  if (!url) return "failed";
  window.location.assign(url);
  return "going";
}

export type CodeAnswer = "in" | "wrong" | "over" | "limited" | "failed" | "refused";

/** Finish a sign-in that stopped at /sign-in/code. */
export async function sendAppCode(code: string, recovery: boolean): Promise<CodeAnswer> {
  const res = await post(`/api/auth/two-factor/${recovery ? "verify-backup-code" : "verify-totp"}`, { code: code.replace(/\s/g, "") });
  if (!res) return "failed";
  if (res.ok) return "in";
  if (res.status === 429) return "limited";
  const why = await codeOf(res);
  if (why === "INVALID_CODE" || why === "INVALID_BACKUP_CODE") return "wrong";
  return why === "INVALID_TWO_FACTOR_COOKIE" || why === "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE" ? "over" : "failed";
}
