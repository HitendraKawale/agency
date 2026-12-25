import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Arrived } from "@/components/platform/sign-in/arrival";
import { currentViewer } from "@/lib/auth/server";
import { cardOf } from "@/lib/server/card";
import { safeNext } from "@/lib/auth/next";

export const metadata: Metadata = { title: "You're in" };

type Props = { searchParams: Promise<{ next?: string | string[] }> };

// /sign-in/welcome: where GitHub lands (`welcomePath`, lib/auth/link.ts). The crew see their card and go on from
// there; a client has none, so they go straight on.
export default async function WelcomePage({ searchParams }: Props) {
  const to = safeNext((await searchParams).next);
  const me = await currentViewer();
  if (!me) redirect(`/sign-in?next=${encodeURIComponent(to)}`);
  if (me.kind === "client") redirect(to === "/c" || to.startsWith("/c/") ? to : "/c");
  return <Arrived card={await cardOf(me)} next={to} />;
}
