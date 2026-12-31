// Where /admin/referrals reads from: Postgres, or nothing on the fixtures, which have no referrers. Every page that asks starts
// with requirePrices(), because a referrer's share is prices from end to end.
import { cache } from "react";
import type { InvoiceRecord } from "@/lib/invoices/record";
import { loadWaitingInvites, type WaitingInvite } from "@/lib/referrals/invite";
import { countInvites, loadInvoiceReferral, loadReferrals, type InvoiceReferral, type ReferralsData } from "@/lib/referrals/load";
import { hasDatabase, run } from "./runtime";

export async function referralsData(): Promise<ReferralsData & { invites: WaitingInvite[]; live: boolean }> {
  if (!hasDatabase()) return { referrers: [], linkable: [], invites: [], live: false };
  const [data, invites] = await Promise.all([run(loadReferrals()), run(loadWaitingInvites())]);
  return { ...data, invites, live: true };
}

/** An issued invoice's outside costs and who earns on it; null for a draft, a credit note or a fixture. */
export const invoiceReferral = async (i: InvoiceRecord, live: boolean): Promise<InvoiceReferral | null> => (live && hasDatabase() && i.kind === "invoice" && i.number ? run(loadInvoiceReferral(i)) : null);

/** How many people referrers have asked us to add, for the sidebar. */
export const waitingReferrers = cache(async (): Promise<number> => (hasDatabase() ? run(countInvites()) : 0));
