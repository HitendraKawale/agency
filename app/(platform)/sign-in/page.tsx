import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignInForm } from "@/components/platform/sign-in/sign-in-form";
import { currentViewer, githubApp } from "@/lib/auth/server";
import { hasDatabase } from "@/lib/server/runtime";
import { safeNext } from "@/lib/auth/next";

export const metadata: Metadata = { title: "Sign in" };

type Props = { searchParams: Promise<{ next?: string | string[]; error?: string | string[]; via?: string | string[] }> };

// /sign-in: an email field and a button, for the crew and for clients, and GitHub for crew who linked it in Settings. The emailed link signs you in and goes
// on to `next` (/admin unless proxy.ts sent you here from somewhere else); a client sent to /admin lands on /c,
// since requireCrew sends them there.
export default async function SignInPage({ searchParams }: Props) {
  const { next, error, via } = await searchParams;
  const to = safeNext(next);
  const me = await currentViewer();
  if (me) redirect(me.kind === "client" && to !== "/c" && !to.startsWith("/c/") ? "/c" : to);
  return <SignInForm next={to} github={hasDatabase() && githubApp() !== undefined} failed={error === undefined ? null : via === "github" ? (error === "access_denied" ? "github-cancelled" : "github") : error === "failed_to_create_user" ? "refused" : "spent"} />;
}
