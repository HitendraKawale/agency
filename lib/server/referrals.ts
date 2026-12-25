// Where /admin/referrals reads from: Postgres, or nothing on the fixtures, which have no referrers. Every page that asks starts
// with requirePrices(), because a referrer's share is prices from end to end.
import { cache } from "react";
import type { InvoiceRecord } from "@/lib/invoices/record";
import { istDate } from "@/lib/platform/format";
import { countOwed, loadInvoiceReferral, loadReferrals, type InvoiceReferral, type ReferralsData } from "@/lib/referrals/load";
import { hasDatabase, run } from "./runtime";

export async function referralsData(): Promise<ReferralsData & { todayIso: string; live: boolean }> {
  const todayIso = istDate(new Date());
  if (!hasDatabase()) return { referrers: [], tagged: [], taggable: [], clients: [], todayIso, live: false };
  return { ...(await run(loadReferrals())), todayIso, live: true };
}

/** An issued invoice's outside costs and who earns on it; null for a draft, a credit note or a fixture. */
export const invoiceReferral = async (i: InvoiceRecord, live: boolean): Promise<InvoiceReferral | null> => (live && hasDatabase() && i.kind === "invoice" && i.number ? run(loadInvoiceReferral(i)) : null);

/** How many referrers are owed something, for the sidebar. */
export const owedReferrers = cache(async (): Promise<number> => (hasDatabase() ? run(countOwed()) : 0));
