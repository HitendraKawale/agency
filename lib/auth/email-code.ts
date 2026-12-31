// The six-digit code emailed to sign in with. Better Auth's email-otp plugin makes and checks it: a code works once and is
// thrown away after three wrong tries. What it doesn't stop is asking for code after code for somebody's address and guessing three
// times at each, from many places at once, so this counts the codes asked for per address: at most 21 guesses an hour out of a million.
// It counts whoever's address it is, so being told to wait says nothing about who is crew.
import { createHash, createHmac } from "node:crypto";
import type { BetterAuthPlugin, GenericEndpointContext } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { emailOTP } from "better-auth/plugins/email-otp";
import { sql } from "drizzle-orm";
import type { Database } from "@/lib/db/db";
import { authRateLimit } from "@/lib/db/schema";
import { CODE_MINUTES } from "./link";

const PER_HOUR = 7;
const HOUR = 60 * 60 * 1000;
const SEND = "/email-otp/send-verification-otp";

/** The plugin's other uses for a code; none is ours. */
export const UNUSED_CODE_PATHS = ["/email-otp/check-verification-otp", "/email-otp/verify-email", "/email-otp/request-password-reset", "/email-otp/reset-password", "/forget-password/email-otp", "/email-otp/request-email-change", "/email-otp/change-email"];

export const emailCode = (send: (email: string, code: string, ctx?: GenericEndpointContext) => Promise<void>, secret: string) =>
  emailOTP({
    otpLength: 6,
    expiresIn: CODE_MINUTES * 60,
    allowedAttempts: 3,
    // a plain hash of six digits is undone in a second by whoever has the table
    storeOTP: { hash: async (code) => createHmac("sha256", secret).update(`email-code:${code}`).digest("base64url") },
    sendVerificationOTP: ({ email, otp }, ctx) => send(email, otp, ctx),
  });

/** Counts the codes asked for per address, and refuses any that isn't for signing in. */
export const codeLimit = (db: Database) =>
  ({
    id: "code-limit",
    hooks: {
      before: [
        {
          matcher: (ctx) => ctx.path === SEND,
          handler: createAuthMiddleware(async (ctx) => {
            const { email, type } = (ctx.body ?? {}) as { email?: unknown; type?: unknown };
            if (typeof email !== "string" || type !== "sign-in") throw new APIError("BAD_REQUEST");
            const key = `email-code:${createHash("sha256").update(email.trim().toLowerCase()).digest("base64url")}`;
            const now = Date.now();
            const over = sql`${authRateLimit.lastRequest} < ${now - HOUR}`;
            const [row] = await db
              .insert(authRateLimit)
              .values({ id: crypto.randomUUID(), key, count: 1, lastRequest: now })
              .onConflictDoUpdate({
                target: authRateLimit.key,
                // the hour runs from the first one
                set: { count: sql`case when ${over} then 1 else ${authRateLimit.count} + 1 end`, lastRequest: sql`case when ${over} then ${now} else ${authRateLimit.lastRequest} end` },
              })
              .returning({ count: authRateLimit.count });
            if ((row?.count ?? 1) > PER_HOUR) throw new APIError("TOO_MANY_REQUESTS", { code: "TOO_MANY_CODES", message: "Too many codes for this address" });
          }),
        },
      ],
    },
  }) satisfies BetterAuthPlugin;
