// Sign-in calls from the browser, to Better Auth's endpoints (app/api/auth/[...all]/route.ts). Plain fetch:
// the form needs two calls, so Better Auth's client library isn't worth its weight here.

export type SendResult = "sent" | "limited" | "failed";

/** Ask for a sign-in link. A crew address gets an email; any other address gets the same "sent". */
export async function sendSignInLink(email: string, next: string): Promise<SendResult> {
  const res = await fetch("/api/auth/sign-in/magic-link", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, callbackURL: next, errorCallbackURL: "/sign-in" }),
  }).catch(() => null);
  if (!res) return "failed";
  if (res.status === 429) return "limited";
  return res.ok ? "sent" : "failed";
}

/** End the session and go to /sign-in. */
export async function signOut() {
  await fetch("/api/auth/sign-out", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).catch(() => null);
  window.location.assign("/sign-in");
}
