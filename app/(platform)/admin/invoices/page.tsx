import type { Metadata } from "next";
import { InvoicesView } from "@/components/platform/invoice/invoices-view";
import { requirePrices } from "@/lib/auth/server";
import { parseInvoiceView, yearsOf } from "@/lib/invoices/list";
import { yearOf } from "@/lib/invoices/number";
import { invoicesData, toBillData } from "@/lib/server/invoices";

export const metadata: Metadata = { title: "Invoices" };

type Props = { searchParams: Promise<{ view?: string | string[]; year?: string; new?: string; today?: string }> };

// Invoices (A7). The view and the financial year are in the URL; `?new=1` opens the form, for Cmd K.
export default async function Invoices({ searchParams }: Props) {
  const [, { view, year, new: adding, today }] = await Promise.all([requirePrices(), searchParams]);
  const data = await invoicesData(today);
  const asked = Number(year);
  return (
    <InvoicesView
      {...data}
      toBill={await toBillData(data)}
      view={parseInvoiceView(view)}
      year={yearsOf(data.invoices, data.todayIso).find((y) => y === asked) ?? yearOf(data.todayIso)}
      initialNew={adding !== undefined}
    />
  );
}
