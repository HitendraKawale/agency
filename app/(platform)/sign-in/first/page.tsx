import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FirstVisit } from "@/components/platform/sign-in/first-visit";
import type { Signature } from "@/components/platform/sign-in/handshake";
import { safeNext } from "@/lib/auth/next";
import { currentViewer } from "@/lib/auth/server";
import { meFor } from "@/lib/server/me";

export const metadata: Metadata = { title: "Welcome" };

/** Who signs the line under the handshake. The picture is Blank's card until Arie's own photo is in public/platform/welcome. */
const SIGNATURE: Signature = { name: "Arie", picture: "/email/card-blank.png" };

type Props = { searchParams: Promise<{ next?: string | string[] }> };

// /sign-in/first: a client's or referrer's first visit (components/platform/sign-in/first-visit.tsx). The sign-in page sends
// them here after their code, and the /c pages (requireViewer) when they came in by an emailed link. Anyone who has had it,
// and the crew, go straight on.
export default async function FirstVisitPage({ searchParams }: Props) {
  const asked = safeNext((await searchParams).next);
  const me = await currentViewer();
  if (!me) redirect(`/sign-in?next=${encodeURIComponent(asked)}`);
  if (me.kind === "crew") redirect(asked);
  const to = asked === "/c" || asked.startsWith("/c/") ? asked : "/c";
  const card = await meFor(me);
  if (!card || card.welcomedIso) redirect(to);
  return <FirstVisit first={card} next={to} signature={SIGNATURE} onProjects={me.projectIds.length > 0} />;
}
