// The second step of signing in, for crew who turned on an authenticator app in Settings.
//
// Better Auth's own two-factor plugin only asks for a code after a password, username or phone sign-in. Ours are an emailed
// code, a link and GitHub, which it lets straight through, so this asks after those: the session that was just made is
// deleted, and what the browser gets instead is the plugin's own challenge (a signed cookie that lasts ten minutes and
// five tries) and a trip to CODE_PATH. The plugin's /two-factor/verify-totp and /verify-backup-code take it from there and
// make the real session. There is never a half signed-in session for a page to forget to check.
import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { deleteSessionCookie } from "better-auth/cookies";
import { generateRandomString } from "better-auth/crypto";
import { CODE_PATH } from "./link";

const CHALLENGE_SECONDS = 10 * 60;
const EMAIL_CODE = "/sign-in/email-otp";
const SIGN_INS = ["/magic-link/verify", "/callback/:id", EMAIL_CODE];

/** Where the sign-in was about to go: the redirect it answered with. */
const goingTo = (returned: unknown): string | null => {
  const headers = returned && typeof returned === "object" && "headers" in returned ? returned.headers : undefined;
  return headers instanceof Headers ? headers.get("location") : headers && typeof headers === "object" && "location" in headers ? String(headers.location) : null;
};

export const secondStep = () =>
  ({
    id: "second-step",
    hooks: {
      before: [
        {
          // The plugin counts wrong codes only while signing in, so a browser that is signed in could guess here for ever, and
          // use what it found to turn codes off. Settings counts its own (security.ts), and asks without a request.
          matcher: (ctx) => (ctx.path ?? "").startsWith("/two-factor/verify-") && ctx.request !== undefined,
          handler: createAuthMiddleware(async (ctx) => {
            if (await getSessionFromCtx(ctx)) throw new APIError("FORBIDDEN", { message: "Already signed in" });
          }),
        },
      ],
      after: [
        {
          matcher: (ctx) => SIGN_INS.includes(ctx.path ?? ""),
          handler: createAuthMiddleware(async (ctx) => {
            const made = ctx.context.newSession;
            if (!made) return;
            const user = await ctx.context.internalAdapter.findUserById(made.user.id);
            if (!user || !("twoFactorEnabled" in user) || user.twoFactorEnabled !== true) return;

            await ctx.context.internalAdapter.deleteSession(made.session.token);
            deleteSessionCookie(ctx, true);
            ctx.context.setNewSession(null);

            const challenge = `2fa-${generateRandomString(32)}`;
            const expiresAt = new Date(Date.now() + CHALLENGE_SECONDS * 1000);
            await ctx.context.internalAdapter.createVerificationValue({ identifier: challenge, value: user.id, expiresAt });
            await ctx.context.internalAdapter.createVerificationValue({ identifier: `2fa-attempts-${challenge}`, value: "0", expiresAt });
            const cookie = ctx.context.createAuthCookie("two_factor", { maxAge: CHALLENGE_SECONDS });
            await ctx.setSignedCookie(cookie.name, challenge, ctx.context.secret, cookie.attributes);

            // the page asked for this one itself, so it is told, not sent somewhere
            if (ctx.path === EMAIL_CODE) return ctx.json({ appCode: true });

            const site = new URL(ctx.context.baseURL).origin;
            const next = new URL(goingTo(ctx.context.returned) ?? "/admin", site);
            throw ctx.redirect(`${site}${CODE_PATH}?next=${encodeURIComponent(next.origin === site ? next.pathname + next.search : "/admin")}`);
          }),
        },
      ],
    },
  }) satisfies BetterAuthPlugin;
