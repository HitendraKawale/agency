// Sign-in calls from the browser, to Better Auth's endpoints (app/api/auth/[...all]/route.ts). Plain fetch:
// the form needs two calls, so Better Auth's client library isn't worth its weight here.

export type SendResult = "sent" | "limited" | "failed";

/** Ask for a sign-in link. A crew address gets an email; any other address gets the same "sent". */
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
    body: JSON.stringify({ provider: "github", callbackURL: next, errorCallbackURL: `/sign-in?via=github&next=${encodeURIComponent(next)}` }),
  }).catch(() => null);
  if (!res?.ok) return res?.status === 429 ? "limited" : "failed";
  const { url } = (await res.json()) as { url?: string };
  if (!url) return "failed";
  window.location.assign(url);
  return "going";
}

export type CodeAnswer = "in" | "wrong" | "over" | "limited" | "failed";

/** Finish a sign-in that stopped at /sign-in/code. */
export async function sendCode(code: string, recovery: boolean): Promise<CodeAnswer> {
  const res = await fetch(`/api/auth/two-factor/${recovery ? "verify-backup-code" : "verify-totp"}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code: code.replace(/\s/g, "") }),
  }).catch(() => null);
  if (!res) return "failed";
  if (res.ok) return "in";
  if (res.status === 429) return "limited";
  const { code: why } = (await res.json().catch(() => ({}))) as { code?: string };
  if (why === "INVALID_CODE" || why === "INVALID_BACKUP_CODE") return "wrong";
  return why === "INVALID_TWO_FACTOR_COOKIE" || why === "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE" ? "over" : "failed";
}
