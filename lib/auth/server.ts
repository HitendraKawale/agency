// Sign-in on the Next server: the one Better Auth instance (built on the runtime's database the first time
// it is asked for), and `requireCrew()`, which every /admin page and route handler calls. Signed in means
// a live session whose email is still on a `crew` row, so clearing a crew member's email locks them out
// at once.
import { Effect } from "effect";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { plainTextSelectors, render } from "react-email";
import { Db } from "@/lib/db/db";
import { Mailer, type MailFailed } from "@/lib/jobs/mail";
import { crew as fixtureCrew, currentCrewId } from "@/lib/platform/fixtures/pipeline";
import { hasDatabase, run } from "@/lib/server/runtime";
import { authOrigins, crewByEmail, makeAuth, type Auth } from "./auth";
import SignIn, { SUBJECT } from "./emails/sign-in";

const FROM = "Blank <sign-in@blankinterfaces.com>";

/** The email with its link, as HTML and plain text. */
export async function renderSignIn(url: string) {
  const email = SignIn({ url });
  const [html, text] = await Promise.all([render(email), render(email, { plainText: true, htmlToTextOptions: { selectors: plainTextSelectors } })]);
  return { html, text };
}

/**
 * Send the link through Resend. Without RESEND_API_KEY in development it prints the link to the server
 * log instead, so a local sign-in needs no email.
 */
export const sendSignInLink = (mailer: Mailer["Service"]) => (email: string, url: string) =>
  Effect.runPromise(
    Effect.gen(function* () {
      if (!mailer.configured && process.env.NODE_ENV !== "production") return yield* Effect.log(`sign-in link for ${email}: ${url}`);
      const { html, text } = yield* Effect.promise(() => renderSignIn(url));
      yield* mailer.send({ from: FROM, to: [email], subject: SUBJECT, html, text }, crypto.randomUUID());
    }).pipe(Effect.catchTag("MailFailed", (e: MailFailed) => Effect.die(new Error(e.message)))),
  );

let auth: Promise<Auth> | undefined;

/** The server's Better Auth, made on first use. */
export const getAuth = (): Promise<Auth> =>
  (auth ??= run(
    Effect.gen(function* () {
      const db = yield* Db;
      const mailer = yield* Mailer;
      const secret = process.env.BETTER_AUTH_SECRET;
      if (!secret) return yield* Effect.die(new Error("BETTER_AUTH_SECRET is not set"));
      return makeAuth({ db: db.drizzle, sendLink: sendSignInLink(mailer), secret, ...authOrigins() });
    }),
  ));

export type SignedIn = { id: string; name: string; initials: string };

/** The crew member signed in on this request, or null. Asked once per request however many callers. */
export const currentCrew = cache(async (): Promise<SignedIn | null> => {
  // first, before anything else: reading the request makes the page dynamic, so `next build` never tries
  // to prerender a signed-in page (and never needs BETTER_AUTH_SECRET to build)
  const requestHeaders = await headers();
  // no database in development: /admin runs on the fixtures as Aryan, as it did before sign-in
  if (!hasDatabase()) {
    if (process.env.NODE_ENV === "production") return null;
    return fixtureCrew.find((c) => c.id === currentCrewId) ?? null;
  }
  const session = await (await getAuth()).api.getSession({ headers: requestHeaders });
  if (!session) return null;
  const member = await run(
    Effect.gen(function* () {
      const db = yield* Db;
      return yield* Effect.promise(() => crewByEmail(db.drizzle, session.user.email));
    }),
  );
  return member ? { id: member.id, name: member.name, initials: member.initials } : null;
});

/** The signed-in crew member; anyone else goes to /sign-in. */
export async function requireCrew(): Promise<SignedIn> {
  const me = await currentCrew();
  if (!me) redirect("/sign-in");
  return me;
}
