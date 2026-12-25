import type { Metadata } from "next";
import { AnalyticsView } from "@/components/platform/analytics/analytics-view";
import { NoDatabase } from "@/components/platform/system/no-database";
import { parsePeriod } from "@/lib/analytics/numbers";
import { requirePrices } from "@/lib/auth/server";
import { analyticsData } from "@/lib/server/system";

export const metadata: Metadata = { title: "Analytics" };

type Props = { searchParams: Promise<{ year?: string | string[]; month?: string | string[] }> };

// Analytics (A15): requests, what they became and the money, from our own database. Visitors are in Vercel. The period is in the URL.
export default async function Analytics({ searchParams }: Props) {
  const [, { year, month }] = await Promise.all([requirePrices(), searchParams]);
  const data = await analyticsData();
  return data ? <AnalyticsView {...data} period={parsePeriod(year, month, data.todayIso)} /> : <NoDatabase title="Analytics" icon="analytics" />;
}
