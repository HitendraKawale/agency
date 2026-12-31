// Sign-in for the crew and for clients: Better Auth with a six-digit code sent by email (email-code.ts), and GitHub or a passkey
// for crew who added one in Settings. Crew can also ask themselves for a code from an authenticator app (second-step.ts). A crew invite
// is finished with an emailed link instead, which `blank sign-in-link` makes too. Both leave a 30-day session cookie. Only an address on a `crew` row, a client's contact
// address while one of their projects is shared (lib/db/portal.ts), a referrer's who hasn't ended, or an address on an open crew invite
// (lib/crew/invites.ts) or on a referrer's joining link in the browser that typed it there (lib/referrals/join.ts), gets an email or an account; anyone else sees
// the same "check your email" and nothing is sent, so the form doesn't tell a stranger who is crew or a client.
// `makeAuth` is the whole setup and takes its database and mail sender, so the server (lib/auth/server.ts) and
// the database tests each build one on their own.
import { passkey } from "@better-auth/passkey";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { betterAuth } from "better-auth/minimal";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins/magic-link";
import { twoFactor } from "better-auth/plugins/two-factor";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { acceptClaim, openClaim } from "@/lib/crew/invites";
import type { Database } from "@/lib/db/db";
import { sharedWith } from "@/lib/db/portal";
import { authAccount, authPasskey, authRateLimit, authSession, authTwoFactor, authUser, authVerification, crew, referrer } from "@/lib/db/schema";
import { acceptJoining, JOIN_COOKIE, openJoining } from "@/lib/referrals/join";
import { codeLimit, emailCode, UNUSED_CODE_PATHS } from "./email-code";
import { JOIN_PATH, LINK_MINUTES } from "./link";
import { secondStep } from "./second-step";

const SESSION_DAYS = 30;

export type CrewMember = typeof crew.$inferSelect;

/** The crew row whose address is `email`, whatever its case, or undefined. */
export async function crewByEmail(db: Database, email: string): Promise<CrewMember | undefined> {
  const [row] = await db
    .select()
    .from(crew)
    .where(and(sql`lower(${crew.email}) = ${email.trim().toLowerCase()}`, isNull(crew.removedAt)))
    .limit(1);
  return row;
}

/** The referrer whose address is `email` and who hasn't ended, or undefined. */
export async function referrerByEmail(db: Database, email: string): Promise<{ id: string; name: string } | undefined> {
  const [row] = await db
    .select({ id: referrer.id, name: referrer.name })
    .from(referrer)
    .where(and(sql`lower(${referrer.email}) = ${email.trim().toLowerCase()}`, isNull(referrer.endedAt)))
    .orderBy(asc(referrer.createdAt))
    .limit(1);
  return row;
}

/**
 * Who `email` signs in as: a crew member, someone outside the crew, or nobody (null). Outside the crew is a client with
 * shared projects (newest first), a referrer (`referrerId`), or both; a referrer with no projects has none.
 */
export async function whoIs(db: Database, email: string): Promise<{ kind: "crew"; member: CrewMember } | { kind: "client"; name: string; projectIds: string[]; referrerId: string | null } | null> {
  const member = await crewByEmail(db, email);
  if (member) return { kind: "crew", member };
  const [shared, referring] = await Promise.all([sharedWith(db, email), referrerByEmail(db, email)]);
  const [newest] = shared;
  const name = newest?.contactName ?? referring?.name;
  return name ? { kind: "client", name, projectIds: shared.map((p) => p.projectId), referrerId: referring?.id ?? null } : null;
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

const refusedJoin = () => new APIError("FORBIDDEN", { code: "JOIN_REFUSED", message: "This link can't be used any more" });

export type AuthDeps = {
  db: Database;
  /** Send `url` to `email`. Only called for an address that may sign in (`whoIs`) or is `joining` the crew on an invite. */
  sendLink: (email: string, url: string, joining: boolean) => Promise<void>;
  /** Send the code to sign in with. Only called for an address that may sign in. */
  sendCode: (email: string, code: string) => Promise<void>;
  secret: string;
  /** where the links point: www.blankinterfaces.com, a preview's branch URL, the portless URL locally */
  baseURL: string;
  /** our GitHub OAuth app; no GitHub sign-in without it */
  github?: { clientId: string; clientSecret: string };
  /** other origins the form may post from (a preview's own deployment URL) */
  trustedOrigins?: string[];
  /** where the one line per sign-in request goes; the server's log unless given */
  log?: (line: string) => void;
};

export function makeAuth({ db, sendLink, sendCode, secret, baseURL, github, trustedOrigins = [], log = console.info }: AuthDeps) {
  /**
   * A code was right, in a browser that opened a referrer's joining link and typed this address on it: they join as the
   * session is made. Someone who can't, and is nobody here yet, gets no session: it would sign them in as nobody.
   */
  const joinHere = async (userId: string, token: string | null | undefined) => {
    if (!token) return;
    const [user] = await db.select({ email: authUser.email }).from(authUser).where(eq(authUser.id, userId));
    if (!user) return;
    if (await openJoining(db, token, user.email)) await acceptJoining(db, token, user.email);
    if (!(await whoIs(db, user.email))) throw refusedJoin();
  };
  return betterAuth({
    appName: "Blank",
    secret,
    baseURL,
    trustedOrigins: [baseURL, ...trustedOrigins],
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user: authUser, session: authSession, account: authAccount, verification: authVerification, rateLimit: authRateLimit, twoFactor: authTwoFactor, passkey: authPasskey },
    }),
    session: { expiresIn: SESSION_DAYS * 24 * 60 * 60, updateAge: 24 * 60 * 60 },
    // GitHub never makes an account, and never finds one by its email: only an account linked in Settings signs in, so
    // whoever holds a crew address at GitHub gets nothing by it
    socialProviders: github ? { github: { ...github, disableSignUp: true } } : {},
    account: { encryptOAuthTokens: true, accountLinking: { enabled: true, disableImplicitLinking: true, allowDifferentEmails: true, trustedProviders: ["github"] } },
    // these change how someone signs in, so they are server actions that check who is asking (admin/settings/security.ts)
    disabledPaths: ["/link-social", "/unlink-account", "/get-access-token", "/refresh-token", "/passkey/generate-register-options", "/passkey/verify-registration", "/passkey/list-user-passkeys", "/passkey/delete-passkey", "/passkey/update-passkey", "/two-factor/enable", "/two-factor/disable", "/two-factor/get-totp-uri", "/two-factor/generate-backup-codes", "/two-factor/send-otp", "/two-factor/verify-otp", ...UNUSED_CODE_PATHS],
    // a function instance's memory isn't shared, so the counts live in Postgres
    rateLimit: { storage: "database" },
    advanced: { ipAddress: { ipAddressHeaders: ["x-real-ip", "x-forwarded-for"] } },
    databaseHooks: {
      user: {
        create: {
          // the second guard: no account for an address that isn't crew or a client, whatever asked for it
          before: async (user, ctx) => {
            const who = await whoIs(db, user.email);
            const name = who ? (who.kind === "crew" ? who.member.name : who.name) : ((await openClaim(db, user.email)) ?? (await openJoining(db, ctx?.getCookie(JOIN_COOKIE), user.email)))?.name;
            // the link stopped between the code and typing it
            if (!name && ctx?.path === "/sign-in/email-otp" && ctx.getCookie(JOIN_COOKIE)) throw refusedJoin();
            if (!name) return false;
            return { data: { ...user, email: user.email.toLowerCase(), name } };
          },
        },
      },
      session: {
        create: {
          // An emailed link was opened, so the address is theirs. It makes them crew only if it was asked for by the
          // join page: anyone holding an invite can write any address on it, and a client signing in to /c must not
          // become crew because someone wrote theirs.
          before: async (session, ctx) => {
            if (ctx?.path === "/sign-in/email-otp") return joinHere(session.userId, ctx.getCookie(JOIN_COOKIE));
            if (ctx?.path !== "/magic-link/verify" || ctx.query?.callbackURL !== JOIN_PATH) return;
            const [user] = await db.select({ email: authUser.email }).from(authUser).where(eq(authUser.id, session.userId));
            if (user) await acceptClaim(db, user.email);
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
          const who = await whoIs(db, email);
          const joining = new URL(url).searchParams.get("callbackURL") === JOIN_PATH && who?.kind !== "crew" && (await openClaim(db, email)) !== null;
          if (who || joining) {
            await sendLink(email, url, joining);
            log(`sign-in: link sent to ${email} (${joining ? "joining on an invite" : who?.kind})`);
          } else {
            log(`sign-in: an address at ${email.split("@")[1] ?? "?"} is not crew or a client with a shared project, nothing sent`);
          }
        },
      }),
      codeLimit(db),
      emailCode(async (email, code, ctx) => {
        const who = (await whoIs(db, email)) ?? ((await openJoining(db, ctx?.getCookie(JOIN_COOKIE), email)) && { kind: "joining as a referrer" });
        if (who) await sendCode(email, code);
        log(who ? `sign-in: code sent to ${email} (${who.kind})` : `sign-in: an address at ${email.split("@")[1] ?? "?"} is not crew or a client with a shared project, nothing sent`);
      }, secret),
      twoFactor({ issuer: "BLANK", allowPasswordless: true }),
      // A passkey signs in without the code from an authenticator app, because it is two steps itself: the device, and the
      // face, fingerprint or PIN that `userVerification` makes it ask for. It is kept for the whole domain, so moving off
      // www wouldn't lose anyone's; the answer must still come from this site's own address.
      passkey({ rpName: "BLANK", rpID: new URL(baseURL).hostname.replace(/^www\./, ""), origin: [baseURL, ...trustedOrigins].map((o) => new URL(o).origin), authenticatorSelection: { residentKey: "required", userVerification: "required" } }),
      secondStep(),
      nextCookies(), // last, so a server action's Set-Cookie reaches the browser
    ],
  });
}

export type Auth = ReturnType<typeof makeAuth>;
