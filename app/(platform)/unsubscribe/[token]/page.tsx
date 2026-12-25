import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { Effect } from "effect";
import { Button } from "@/components/platform/button";
import { readToken } from "@/lib/broadcasts/link";
import { Db } from "@/lib/db/db";
import { unsubscribe } from "@/lib/db/schema";
import { hasDatabase, run } from "@/lib/server/runtime";

// the address of this page is signed for one person, so no page it leads to is told it
export const metadata: Metadata = { title: "Unsubscribe", referrer: "no-referrer" };

const isOff = (email: string) =>
  run(
    Effect.gen(function* () {
      const { use } = yield* Db;
      return yield* use(async (db) => (await db.$count(unsubscribe, eq(unsubscribe.email, email))) > 0);
    }),
  );

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ failed?: string }> };

// /unsubscribe/<token>, from the foot of a broadcast. Opening it changes nothing; its button posts to /api/unsubscribe, with
// or without JavaScript.
export default async function Unsubscribe({ params, searchParams }: Props) {
  const [{ token }, { failed }] = await Promise.all([params, searchParams]);
  const who = hasDatabase() ? readToken(decodeURIComponent(token)) : null;
  const off = who ? await isOff(who.email) : false;
  return (
    <main className="pf-c">
      <div className="pf-c-page">
        <header className="pf-c-top">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/platform/wordmark.svg" alt="BLANK" />
        </header>
        <div className="pf-c-intro">
          {who ? (
            <>
              <h1 className="pf-c-title">{off ? "You're unsubscribed" : "Stop our broadcasts?"}</h1>
              <p className="pf-c-text">
                {off ? (
                  <>We won&apos;t send {who.email} any more broadcasts. Emails about your own project still come.</>
                ) : (
                  <>These are the notes we send everyone at once, to {who.email}. Emails about your own project still come.</>
                )}
              </p>
              {failed && <p className="pf-c-text" role="alert">That didn&apos;t save. Try again.</p>}
              <form className="pf-c-action" method="post" action={`/api/unsubscribe/${token}`}>
                {off && <input type="hidden" name="back" value="1" />}
                <Button type="submit" size="md" tone={off ? "quiet" : "primary"}>
                  {off ? "Put me back on" : "Unsubscribe"}
                </Button>
              </form>
            </>
          ) : (
            <>
              <h1 className="pf-c-title">This link is broken</h1>
              <p className="pf-c-text">Part of it may have been cut off. Reply to the email and we&apos;ll take you off by hand.</p>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
