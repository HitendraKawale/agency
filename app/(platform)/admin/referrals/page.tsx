import type { Metadata } from "next";
import { ReferralsView } from "@/components/platform/referrals/referrals-view";
import { requirePrices } from "@/lib/auth/server";
import { yearOf } from "@/lib/invoices/number";
import { parseReferralView, referralYears } from "@/lib/referrals/share";
import { referralsData } from "@/lib/server/referrals";

export const metadata: Metadata = { title: "Referrals" };

type Props = { searchParams: Promise<{ view?: string | string[]; year?: string; peek?: string; new?: string }> };

// Referrals (A9). The view and the financial year are in the URL; `?peek=<id>` opens one referrer and `?new=1` the form.
export default async function Referrals({ searchParams }: Props) {
  const [, { view, year, peek, new: adding }] = await Promise.all([requirePrices(), searchParams]);
  const data = await referralsData();
  const asked = Number(year);
  return (
    <ReferralsView
      {...data}
      view={parseReferralView(view)}
      year={referralYears(data.referrers, data.todayIso).find((y) => y === asked) ?? yearOf(data.todayIso)}
      initialPeek={peek}
      initialNew={adding !== undefined}
    />
  );
}
