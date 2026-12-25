import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CodeForm } from "@/components/platform/sign-in/code-form";
import { currentViewer } from "@/lib/auth/server";
import { safeNext } from "@/lib/auth/next";

export const metadata: Metadata = { title: "Enter your code" };

type Props = { searchParams: Promise<{ next?: string | string[] }> };

// /sign-in/code: where the emailed link and GitHub stop for crew who use an authenticator app (lib/auth/second-step.ts).
// Nobody is signed in here yet; the browser only holds the challenge the code is checked against.
export default async function CodePage({ searchParams }: Props) {
  const to = safeNext((await searchParams).next);
  if (await currentViewer()) redirect(to);
  return <CodeForm next={to} />;
}
