// Sign-in on the Next server: the one Better Auth instance (built on the runtime's database the first time
// it is asked for), `requireCrew()`, which every /admin page and route handler calls, and `requireViewer()`,
// which /c calls. Signed in means a live session whose email is still on a `crew` row, or is a client's
// contact address with a project still shared, so clearing a crew email or unsharing a client's last project
// locks them out on their next request.
import { Effect } from "effect";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { cache } from "react";
import { plainTextSelectors, render } from "react-email";
import { may, type Ability, type Access } from "@/lib/crew/access";
import { Db, type Database } from "@/lib/db/db";
import { person } from "@/lib/db/schema";
import { Mailer, type MailFailed } from "@/lib/jobs/mail";
import { crew as fixtureCrew, currentCrewId } from "@/lib/platform/fixtures/pipeline";
import { photoPath } from "@/lib/people/photo";
import { initials } from "@/lib/requests/save";
import { hasDatabase, run } from "@/lib/server/runtime";
import { authOrigins, makeAuth, whoIs, type Auth } from "./auth";
import SignIn, { codeSubject, JOIN_SUBJECT, SUBJECT, type SignInEmail } from "./emails/sign-in";
import { readerOf } from "./reader";

const FROM = "Blank <sign-in@blankinterfaces.com>";

/** The email with its code or its link, as HTML and plain text. */
export async function renderSignIn(what: SignInEmail) {
  const email = SignIn(what);
  const [html, text] = await Promise.all([render(email), render(email, { plainText: true, htmlToTextOptions: { selectors: plainTextSelectors } })]);
  return { html, text };
}

/**
 * Send the code or the link through Resend. Without RESEND_API_KEY in development it prints it to the server
 * log instead, so a local sign-in needs no email.
 */
const sendSignIn = (mailer: Mailer["Service"], db: Database, email: string, what: SignInEmail) =>
  Effect.runPromise(
    Effect.gen(function* () {
      if (!mailer.configured && process.env.NODE_ENV !== "production") return yield* Effect.log(what.code ? `sign-in code for ${email}: ${what.code}` : `sign-in link for ${email}: ${what.url}`);
      const base = authOrigins().baseURL;
      // who it is only dresses the email: a lookup that fails still sends the code
      const reader = yield* Effect.promise(() => readerOf(db, base, email).catch(() => null));
      const { html, text } = yield* Effect.promise(() => renderSignIn({ ...what, base, reader }));
      yield* mailer.send({ from: FROM, to: [email], subject: what.code ? codeSubject(what.code) : what.joining ? JOIN_SUBJECT : SUBJECT, html, text }, crypto.randomUUID());
    }).pipe(Effect.catchTag("MailFailed", (e: MailFailed) => Effect.die(new Error(e.message)))),
  );

/** Our GitHub OAuth app, when its two variables are set. A preview has its own address, which GitHub wouldn't accept. */
export function githubApp(env = process.env) {
  const { GITHUB_CLIENT_ID: clientId, GITHUB_CLIENT_SECRET: clientSecret } = env;
  return clientId && clientSecret && env.VERCEL_ENV !== "preview" ? { clientId, clientSecret } : undefined;
}

let auth: Promise<Auth> | undefined;

/** The server's Better Auth, made on first use. */
export const getAuth = (): Promise<Auth> =>
  (auth ??= run(
    Effect.gen(function* () {
      const db = yield* Db;
      const mailer = yield* Mailer;
      const secret = process.env.BETTER_AUTH_SECRET;
      if (!secret) return yield* Effect.die(new Error("BETTER_AUTH_SECRET is not set"));
      return makeAuth({ db: db.drizzle, sendLink: (email, url, joining) => sendSignIn(mailer, db.drizzle, email, { url, joining }), sendCode: (email, code) => sendSignIn(mailer, db.drizzle, email, { code }), secret, github: githubApp(), ...authOrigins() });
    }),
  ));

export type SignedIn = { id: string; name: string; initials: string } & Access;

/**
 * Who is signed in: a crew member, or someone outside the crew: a client and the projects shared with them (newest share
 * first), a referrer (`referrerId`), or both.
 */
export type Viewer = ({ kind: "crew" } & SignedIn) | { kind: "client"; email: string; name: string; initials: string; projectIds: string[]; referrerId: string | null; welcomed: boolean; /** their profile picture (lib/people/photo.ts) */ photo: string | null };

/** Who is signed in on this request, or null. Asked once per request however many callers. */
export const currentViewer = cache(async (): Promise<Viewer | null> => {
  // first, before anything else: reading the request makes the page dynamic, so `next build` never tries
  // to prerender a signed-in page (and never needs BETTER_AUTH_SECRET to build)
  const requestHeaders = await headers();
  // no database in development: /admin runs on the fixtures as Aryan, as it did before sign-in
  if (!hasDatabase()) {
    if (process.env.NODE_ENV === "production") return null;
    const me = fixtureCrew.find((c) => c.id === currentCrewId);
    return me ? { kind: "crew", ...me, role: "admin", can: [] } : null;
  }
  const session = await (await getAuth()).api.getSession({ headers: requestHeaders });
  if (!session) return null;
  const email = session.user.email;
  return run(
    Effect.gen(function* () {
      const db = yield* Db;
      return yield* Effect.promise(async (): Promise<Viewer | null> => {
        const who = await whoIs(db.drizzle, email);
        if (!who) return null;
        if (who.kind === "crew") return { kind: "crew", id: who.member.id, name: who.member.name, initials: who.member.initials, role: who.member.role, can: who.member.can };
        const [seen] = await db.drizzle.select({ name: person.name, welcomedAt: person.welcomedAt, photo: person.photo }).from(person).where(eq(person.email, email.toLowerCase()));
        const name = seen?.name ?? who.name;
        return { kind: "client", email: email.toLowerCase(), name, initials: initials(name), projectIds: who.projectIds, referrerId: who.referrerId, welcomed: Boolean(seen?.welcomedAt), photo: photoPath(seen?.photo) };
      });
    }),
  );
});

/** The crew member signed in on this request, or null (a client counts as null). */
export async function currentCrew(): Promise<SignedIn | null> {
  const me = await currentViewer();
  return me?.kind === "crew" ? me : null;
}

/** The signed-in crew member; a client goes to their own pages (/c), anyone else to /sign-in. */
export async function requireCrew(): Promise<SignedIn> {
  const me = await currentViewer();
  if (!me) redirect("/sign-in");
  if (me.kind === "client") redirect("/c");
  return me;
}

/** The signed-in crew member when they may do `what` (lib/crew/access.ts), or null. Every /admin write asks this first. */
export async function allowed(what: Ability | "people"): Promise<SignedIn | null> {
  const me = await requireCrew();
  return may(me, what) ? me : null;
}

/** The same for what puts a price in front of a client, a proposal or an invoice: it takes both. */
export async function allowedToSend(): Promise<SignedIn | null> {
  return (await allowed("money")) ? allowed("clients") : null;
}

/** For a page or a file that is prices from end to end: not found for crew who may not see them. */
export async function requirePrices(): Promise<SignedIn> {
  const me = await requireCrew();
  if (!may(me, "money")) notFound();
  return me;
}

/**
 * Whoever is signed in, crew or client, for /c; signed out goes to /sign-in and comes back to `next`. A client or referrer
 * who hasn't had their first visit (they came in by an emailed link, which skips the sign-in page) has it first.
 */
export async function requireViewer(next: string): Promise<Viewer> {
  const me = await currentViewer();
  if (!me) redirect(`/sign-in?next=${encodeURIComponent(next)}`);
  if (me.kind === "client" && !me.welcomed) redirect(`/sign-in/first?next=${encodeURIComponent(next)}`);
  return me;
}
