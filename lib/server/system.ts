// What /admin's Jobs, Checks and Analytics read. All three are only what Postgres has: without one there is nothing to
// show, and they say so.
import { isAdmin, may } from "@/lib/crew/access";
import type { SignedIn } from "@/lib/auth/server";
import { loadDeals } from "@/lib/analytics/load";
import { loadChecks } from "@/lib/checks/load";
import { loadJobs } from "@/lib/jobs/board";
import { istDate } from "@/lib/platform/format";
import { invoicesData } from "./invoices";
import { hasDatabase, run } from "./runtime";

/** Errors and payloads can hold an address or an amount, so only an admin is sent them. */
export const jobsData = async (me: SignedIn) => (hasDatabase() ? run(loadJobs({ admin: isAdmin(me), priced: may(me, "money") })) : null);

export const checksData = async () => (hasDatabase() ? run(loadChecks()) : null);

/** Prices from end to end: the page asks for them first (`requirePrices`). */
export async function analyticsData() {
  if (!hasDatabase()) return null;
  const [deals, { invoices }] = await Promise.all([run(loadDeals()), invoicesData()]);
  // an invoice on a project marked as spam goes with it
  const known = new Set(deals.map((d) => d.projectId));
  return { deals, invoices: invoices.filter((i) => known.has(i.project.id)), todayIso: istDate(new Date()) };
}
