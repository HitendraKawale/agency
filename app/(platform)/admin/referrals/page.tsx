import type { Metadata } from "next";
import { ReferralsView } from "@/components/platform/referrals/referrals-view";
import { requirePrices } from "@/lib/auth/server";
import { referralsData } from "@/lib/server/referrals";

export const metadata: Metadata = { title: "Referrers" };

type Props = { searchParams: Promise<{ peek?: string; new?: string }> };

// Referrers. `?peek=<id>` opens one and `?new=1` the window that adds one.
export default async function Referrals({ searchParams }: Props) {
  const [, { peek, new: adding }] = await Promise.all([requirePrices(), searchParams]);
  const data = await referralsData();
  return <ReferralsView {...data} initialPeek={peek} initialNew={adding !== undefined} />;
}
