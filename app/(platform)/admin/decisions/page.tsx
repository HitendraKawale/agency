import type { Metadata } from "next";
import { DecisionsView } from "@/components/platform/decisions/decisions-view";
import { requireCrew } from "@/lib/auth/server";
import { parseView } from "@/lib/decisions/decision";
import { decisionsData } from "@/lib/server/decisions";

export const metadata: Metadata = { title: "Decisions" };

type Props = { searchParams: Promise<{ view?: string | string[] }> };

// Decisions (A14), for anyone in the crew. The view is in the URL.
export default async function Decisions({ searchParams }: Props) {
  const [, { view }] = await Promise.all([requireCrew(), searchParams]);
  return <DecisionsView data={await decisionsData()} view={parseView(view)} />;
}
