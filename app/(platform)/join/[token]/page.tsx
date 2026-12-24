import type { Metadata } from "next";
import { Effect } from "effect";
import { redirect } from "next/navigation";
import { Join } from "@/components/platform/join/join";
import { currentCrew } from "@/lib/auth/server";
import { findInvite, type OpenInvite } from "@/lib/crew/invites";
import { Db } from "@/lib/db/db";
import { hasDatabase, run } from "@/lib/server/runtime";

// the link is a secret: no page this one leads to is told where it came from
// its preview in WhatsApp or Slack is the same picture for every link, so it says nothing about the invite
const preview = { url: "/platform/pass/invite.jpg", width: 1200, height: 630, alt: "A blank crew badge, waiting for a name." };
export const metadata: Metadata = { title: "Join the crew", referrer: "no-referrer", openGraph: { title: "Join the crew", images: [preview] }, twitter: { card: "summary_large_image", images: [preview] } };

async function load(token: string): Promise<OpenInvite | null> {
  if (hasDatabase()) {
    return run(
      Effect.gen(function* () {
        const { use } = yield* Db;
        return yield* use((db) => findInvite(db, token));
      }),
    );
  }
  // development without a database: /join/preview shows the page
  if (process.env.NODE_ENV === "production" || token !== "preview") return null;
  return { title: "Research", invitedBy: "Aryan", expiresAt: new Date(Date.now() + 6.5 * 86_400_000) };
}

// /join/<token>: a blank crew pass, made out to nobody until whoever opened the link writes their name on it.
export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = await load(token);
  // someone in the crew opening their own invite to check it sees the page; only a used one sends them home
  if (!invite && hasDatabase() && (await currentCrew())) redirect("/admin");
  return <Join token={token} invite={invite && { title: invite.title, invitedBy: invite.invitedBy, expiresIso: invite.expiresAt.toISOString() }} />;
}
