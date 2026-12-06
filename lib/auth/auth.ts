// Sign-in for the crew (and, from M2, clients): Better Auth with one method, a link sent by email. The link
// works once, for 15 minutes, and leaves a 30-day session cookie. Only an address on a `crew` row gets a link
// or an account; anyone else sees the same "check your email" and nothing is sent, so the form doesn't tell
// a stranger who is crew. `makeAuth` is the whole setup and takes its database and mail sender, so the
// server (lib/auth/server.ts) and the database tests each build one on their own.
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { betterAuth } from "better-auth/minimal";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins/magic-link";
import { sql } from "drizzle-orm";
import type { Database } from "@/lib/db/db";
import { authAccount, authRateLimit, authSession, authUser, authVerification, crew } from "@/lib/db/schema";
import { LINK_MINUTES } from "./link";

const SESSION_DAYS = 30;

export type CrewMember = typeof crew.$inferSelect;

/** The crew row whose address is `email`, whatever its case, or undefined. */
export async function crewByEmail(db: Database, email: string): Promise<CrewMember | undefined> {
  const [row] = await db
    .select()
    .from(crew)
    .where(sql`lower(${crew.email}) = ${email.trim().toLowerCase()}`)
    .limit(1);
  return row;
}

/**
 * Where sign-in links point. BETTER_AUTH_URL when set (production, and the portless URL in .env.local);
 * on a preview, the branch's URL, which stays the same across that branch's deployments.
 */
export function authOrigins(env = process.env) {
  const host = (h: string | undefined) => (h ? `https://${h}` : undefined);
  const baseURL = env.BETTER_AUTH_URL ?? host(env.VERCEL_BRANCH_URL) ?? host(env.VERCEL_URL) ?? "http://localhost:3000";
  const trustedOrigins = [host(env.VERCEL_URL), host(env.VERCEL_BRANCH_URL)].filter((o): o is string => Boolean(o));
  return { baseURL, trustedOrigins };
}

export type AuthDeps = {
  db: Database;
  /** Send `url` to `email`. Only called for crew addresses. */
  sendLink: (email: string, url: string) => Promise<void>;
  secret: string;
  /** where the links point: www.blankinterfaces.com, a preview's branch URL, the portless URL locally */
  baseURL: string;
  /** other origins the form may post from (a preview's own deployment URL) */
  trustedOrigins?: string[];
  /** where the one line per sign-in request goes; the server's log unless given */
  log?: (line: string) => void;
};

export function makeAuth({ db, sendLink, secret, baseURL, trustedOrigins = [], log = console.info }: AuthDeps) {
  return betterAuth({
    appName: "Blank",
    secret,
    baseURL,
    trustedOrigins: [baseURL, ...trustedOrigins],
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user: authUser, session: authSession, account: authAccount, verification: authVerification, rateLimit: authRateLimit },
    }),
    session: { expiresIn: SESSION_DAYS * 24 * 60 * 60, updateAge: 24 * 60 * 60 },
    // a function instance's memory isn't shared, so the counts live in Postgres
    rateLimit: { storage: "database" },
    advanced: { ipAddress: { ipAddressHeaders: ["x-real-ip", "x-forwarded-for"] } },
    databaseHooks: {
      user: {
        create: {
          // the second guard: no account for an address that isn't crew, whatever asked for it
          before: async (user) => {
            const member = await crewByEmail(db, user.email);
            return member ? { data: { ...user, email: user.email.toLowerCase(), name: member.name } } : false;
          },
        },
      },
    },
    plugins: [
      magicLink({
        expiresIn: LINK_MINUTES * 60,
        storeToken: "hashed",
        sendMagicLink: async ({ email, url }) => {
          // one line per request, so a link that never arrived can be told apart from one never sent; a
          // stranger's address is logged by its domain only
          if (await crewByEmail(db, email)) {
            await sendLink(email, url);
            log(`sign-in: link sent to ${email}`);
          } else {
            log(`sign-in: an address at ${email.split("@")[1] ?? "?"} is not on the crew, nothing sent`);
          }
        },
      }),
      nextCookies(), // last, so a server action's Set-Cookie reaches the browser
    ],
  });
}

export type Auth = ReturnType<typeof makeAuth>;
