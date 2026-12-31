import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Effect } from "effect";
import { Refer } from "@/components/platform/refer/refer";
import { currentViewer } from "@/lib/auth/server";
import { Db } from "@/lib/db/db";
import { firstName } from "@/lib/platform/format";
import { findJoining } from "@/lib/referrals/join";
import { hasDatabase, run } from "@/lib/server/runtime";

// the link is a secret: no page this one leads to is told where it came from, and its preview is the same for every link
const preview = { url: "/platform/pass/invite.jpg", width: 1200, height: 630, alt: "A blank card, waiting for a name." };
export const metadata: Metadata = { title: "Refer people to Blank", referrer: "no-referrer", robots: { index: false }, openGraph: { title: "Refer people to Blank", images: [preview] }, twitter: { card: "summary_large_image", images: [preview] } };

// /refer/<token>: how a referrer joins (lib/referrals/join.ts). Opening it changes nothing, since chat apps open links too.
export default async function ReferPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const me = await currentViewer();
  const found = hasDatabase()
    ? await run(
        Effect.gen(function* () {
          const { use } = yield* Db;
          return yield* use((db) => findJoining(db, token));
        }),
      )
    : ({ state: "dead" } as const);
  if (found.state === "used" && me?.kind === "client" && me.referrerId === found.referrerId) redirect("/c");
  if (found.state !== "open") return <Refer token={token} state={found.state} signedIn={null} />;
  return <Refer token={token} state="open" name={firstName(found.name)} by={firstName(found.by)} signedIn={me ? (me.kind === "crew" ? { crew: true } : { crew: false, email: me.email, refers: me.referrerId !== null }) : null} />;
}
