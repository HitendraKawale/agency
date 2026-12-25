import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { InvoiceView } from "@/components/platform/invoice/invoice-view";
import { OutsideCosts } from "@/components/platform/referrals/outside-costs";
import { currentCrew, requirePrices } from "@/lib/auth/server";
import { may } from "@/lib/crew/access";
import { activityOf } from "@/lib/invoices/activity";
import { billables } from "@/lib/invoices/billable";
import { nameOf } from "@/lib/invoices/record";
import { initials } from "@/lib/requests/save";
import { invoiceBooks } from "@/lib/server/invoices";
import { pinnedDay } from "@/lib/server/pipeline";
import { invoiceReferral } from "@/lib/server/referrals";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ today?: string }> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  // worked out apart from the page, so it has to check who is asking too
  const [me, { id }, { today }] = await Promise.all([currentCrew(), params, searchParams]);
  const found = me && may(me, "money") ? await invoiceBooks(id, today) : null;
  return { title: found ? `${nameOf(found.invoice)}, ${found.invoice.project.clientName}` : "Invoice" };
}

// One invoice or credit note (A8), by its row's id: a draft has no number to put in the address yet.
export default async function InvoicePage({ params, searchParams }: Props) {
  const [, { id }, { today }] = await Promise.all([requirePrices(), params, searchParams]);
  const found = await invoiceBooks(id, today);
  if (!found) notFound();
  const { invoice: i, books } = found;
  const pinned = pinnedDay(today);
  const referral = await invoiceReferral(i, books.live);
  return (
    <InvoiceView
      // a different invoice starts with its forms closed
      key={i.id}
      invoice={i}
      others={books.invoices.filter((o) => o.id !== i.id)}
      billables={books.toBill.billables}
      bills={(i.paymentId && books.agreed && billables(books.agreed, []).find((b) => b.paymentId === i.paymentId)?.label) || null}
      activity={activityOf(i, { name: i.project.contactName, initials: initials(i.project.contactName) })}
      billing={books.billing}
      businessRev={books.business.rev}
      next={books.next}
      todayIso={books.todayIso}
      live={books.live}
      outside={referral && <OutsideCosts {...referral} />}
      pdfHref={`/admin/invoices/${i.id}/pdf${pinned ? `?today=${pinned}` : ""}`}
    />
  );
}
