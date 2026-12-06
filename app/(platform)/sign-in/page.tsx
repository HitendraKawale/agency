import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignInForm } from "@/components/platform/sign-in/sign-in-form";
import { currentCrew } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Sign in" };

type Props = { searchParams: Promise<{ next?: string | string[]; error?: string | string[] }> };

/** Only a path on this site, never `//elsewhere`: `next` comes from the URL. */
const safeNext = (next: string | string[] | undefined) => (typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/admin");

// /sign-in: an email field and a button. The emailed link signs you in and goes on to `next` (/admin unless
// proxy.ts sent you here from somewhere else). The crew signs in here now, and clients will from M2.
export default async function SignInPage({ searchParams }: Props) {
  const { next, error } = await searchParams;
  const to = safeNext(next);
  if (await currentCrew()) redirect(to);
  return <SignInForm next={to} linkFailed={error !== undefined} />;
}
