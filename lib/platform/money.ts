// A project's money as the Money tab and the client's Invoices page show it: what has been invoiced and paid, what the
// client held back as TDS, what is overdue, what is still to come, and the monthly maintenance (Notion steps 8 and 9).
// The figures are lib/invoices/totals.ts's; this adds the months.
import type { Billable } from "@/lib/invoices/billable";
import type { InvoiceRecord } from "@/lib/invoices/record";
import { isUnpaid, owed } from "@/lib/invoices/status";
import { totalsOf, type Totals } from "@/lib/invoices/totals";
import { daysBetween } from "@/lib/platform/format";
import { gstRegistered } from "@/lib/platform/tax";

export type MaintenanceLine = { name: string; what: string; monthlyPaise: number };

/** A payment that has no invoice yet, tax included, and what it waits for: "30% at design sign-off", "at go-live". */
export type ToInvoice = Pick<Billable, "title" | "label" | "amountPaise" | "monthly"> & { whenIso: string | null };

export type ClientMoney = {
  /** issued and drafted, credit notes too */
  invoices: InvoiceRecord[];
  toInvoice: ToInvoice[];
  /** the tax its invoices carry, and why */
  tax: { word: string; why: string };
  /** billed on the 1st of each month for the month before, from the day it starts; `taxPaise` is on a month */
  maintenance?: { startsIso: string; lines: MaintenanceLine[]; taxPaise: number };
};

export type MonthBar = { monthIso: string; paidPaise: number; owedPaise: number; laterPaise: number };

export type MoneySummary = Totals & {
  /** days the oldest overdue invoice is past due */
  overdueDays: number;
  maintenancePaise: number;
  months: MonthBar[];
};

/** A stored project's money. Null while there is nothing to show: no invoice, and no signed payment to make one from. */
export function storedMoney(invoices: InvoiceRecord[], billables: readonly Billable[]): ClientMoney | null {
  if (invoices.length === 0 && billables.length === 0) return null;
  return {
    invoices,
    toInvoice: billables.map(({ title, label, amountPaise, monthly }) => ({ title, label, amountPaise, monthly, whenIso: null })),
    tax: gstRegistered ? { word: "GST", why: "Added on each invoice" } : { word: "No GST", why: "Blank isn't GST-registered" },
  };
}

const monthOf = (iso: string) => `${iso.slice(0, 7)}-01`;
const shiftMonth = (monthIso: string, by: number) => {
  const d = new Date(`${monthIso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + by);
  return d.toISOString().slice(0, 10);
};

/**
 * The totals, with `monthCount` months from the first invoice, moved on once that would leave this month out: money in the
 * month it came, what is owed in the month it was invoiced, and what is drafted or has a date in the month it is expected.
 */
export function moneySummary(money: ClientMoney, todayIso: string, monthCount = 6): MoneySummary {
  const bars = new Map<string, MonthBar>();
  const bar = (iso: string) => {
    const monthIso = monthOf(iso);
    const b = bars.get(monthIso) ?? { monthIso, paidPaise: 0, owedPaise: 0, laterPaise: 0 };
    bars.set(monthIso, b);
    return b;
  };

  let overdueDays = 0;
  for (const i of money.invoices) {
    if (i.kind === "credit") continue;
    for (const p of i.payments) bar(p.onIso).paidPaise += p.receivedPaise + p.tdsPaise;
    if (i.issuedIso === null) bar(todayIso).laterPaise += i.totalPaise;
    else if (isUnpaid(i.state)) bar(i.issuedIso).owedPaise += owed(i);
    if (i.state === "overdue" && i.dueIso) overdueDays = Math.max(overdueDays, daysBetween(i.dueIso, todayIso));
  }
  for (const t of money.toInvoice) if (t.whenIso) bar(t.whenIso).laterPaise += t.amountPaise;

  const earliest = shiftMonth(monthOf(todayIso), 1 - monthCount);
  const first = monthOf([...money.invoices.map((i) => i.issuedIso ?? todayIso), ...money.toInvoice.flatMap((t) => t.whenIso ?? [])].sort()[0] ?? todayIso);
  const months = Array.from({ length: monthCount }, (_, n) => bar(shiftMonth(first > earliest ? first : earliest, n)));

  const maintenancePaise = money.maintenance?.lines.reduce((sum, l) => sum + l.monthlyPaise, 0) ?? 0;
  if (money.maintenance && maintenancePaise) {
    // the first bill goes out on the 1st of the month after maintenance starts
    for (const b of months) if (b.monthIso > money.maintenance.startsIso) b.laterPaise += maintenancePaise + money.maintenance.taxPaise;
  }

  return { ...totalsOf(money.invoices, money.toInvoice), overdueDays, maintenancePaise, months };
}
