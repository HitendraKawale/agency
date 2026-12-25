import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BusinessSettings } from "@/components/platform/settings/business-settings";
import { SettingsHead } from "@/components/platform/settings/head";
import { requireCrew } from "@/lib/auth/server";
import { isAdmin } from "@/lib/crew/access";
import { businessData } from "@/lib/server/invoices";

export const metadata: Metadata = { title: "Business" };

// What our invoices say about us and where they ask to be paid. For admins: it has the bank account.
export default async function BusinessPage() {
  if (!isAdmin(await requireCrew())) notFound();
  const business = await businessData();
  return (
    <section className="pf-page">
      <SettingsHead tab="business" />
      <div className="pf-set pf-set-business">{business ? <BusinessSettings business={business} /> : <p className="pf-none">These are kept in the database, and there is none here.</p>}</div>
    </section>
  );
}
