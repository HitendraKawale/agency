// A client's money as the Money tab shows it: what has been invoiced and paid, what the client held back as TDS,
// what is overdue, what is still to invoice, and the monthly maintenance (Notion steps 8 and 9).
import { daysBetween } from "@/lib/platform/format";
import { invoiceStatus, invoiceTotals, type BillingProfile, type Invoice, type Issuer } from "@/lib/platform/invoice";

export type MaintenanceLine = { name: string; what: string; monthlyPaise: number };

export type ClientMoney = {
  profile: BillingProfile;
  invoices: Invoice[];
  /** phases not invoiced yet: the fee before tax, when the invoice goes out, and on what ("at go-live") */
  toInvoice: { title: string; amountPaise: number; whenIso: string; when?: string }[];
  /** billed on the 1st of each month for the month before, from the day it starts */
  maintenance?: { startsIso: string; lines: MaintenanceLine[] };
};

export type MonthBar = { monthIso: string; paidPaise: number; owedPaise: number; laterPaise: number };

export type MoneySummary = {
  /** everything this project bills, tax included: the issued invoices and the ones still to come */
  totalPaise: number;
  /** settled invoices, at their full amount: what reached the bank plus the TDS held back */
  paidPaise: number;
  tdsPaise: number;
  overduePaise: number;
  /** days the oldest overdue invoice is past due */
  overdueDays: number;
  toInvoicePaise: number;
  maintenancePaise: number;
  months: MonthBar[];
};

const monthOf = (iso: string) => `${iso.slice(0, 7)}-01`;
const nextMonth = (monthIso: string) => {
  const d = new Date(`${monthIso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString().slice(0, 10);
};

/** The tax on a fee that has no invoice yet, priced the way its invoice will be. */
export function withTax(amountPaise: number, profile: BillingProfile, issuer: Issuer, onIso: string): number {
  const draft: Invoice = { number: "", title: "", issuedIso: onIso, dueIso: onIso, lines: [{ description: "", amountPaise }] };
  return invoiceTotals(draft, profile, issuer).totalPaise;
}

/** Six months from the first invoice: paid, invoiced but not paid, and still to invoice, by month. */
export function moneySummary(money: ClientMoney, issuer: Issuer, todayIso: string, monthCount = 6): MoneySummary {
  let paidPaise = 0;
  let tdsPaise = 0;
  let overduePaise = 0;
  let overdueDays = 0;
  let issuedPaise = 0;
  const bars = new Map<string, MonthBar>();
  const bar = (monthIso: string) => {
    const b = bars.get(monthIso) ?? { monthIso, paidPaise: 0, owedPaise: 0, laterPaise: 0 };
    bars.set(monthIso, b);
    return b;
  };

  for (const inv of money.invoices) {
    const { totalPaise } = invoiceTotals(inv, money.profile, issuer);
    issuedPaise += totalPaise;
    if (inv.paid) {
      paidPaise += totalPaise;
      tdsPaise += inv.paid.tdsPaise;
      bar(monthOf(inv.paid.onIso)).paidPaise += totalPaise;
    } else {
      bar(monthOf(inv.issuedIso)).owedPaise += totalPaise;
      if (invoiceStatus(inv, todayIso) === "overdue") {
        overduePaise += totalPaise;
        overdueDays = Math.max(overdueDays, daysBetween(inv.dueIso, todayIso));
      }
    }
  }

  let toInvoicePaise = 0;
  for (const t of money.toInvoice) {
    const total = withTax(t.amountPaise, money.profile, issuer, t.whenIso);
    toInvoicePaise += total;
    bar(monthOf(t.whenIso)).laterPaise += total;
  }

  const firstIso = [...money.invoices.map((i) => i.issuedIso), ...money.toInvoice.map((t) => t.whenIso)].sort()[0] ?? todayIso;
  const months: MonthBar[] = [];
  let m = monthOf(firstIso);
  for (let i = 0; i < monthCount; i++, m = nextMonth(m)) months.push(bar(m));

  const maintenancePaise = money.maintenance?.lines.reduce((s, l) => s + l.monthlyPaise, 0) ?? 0;
  if (money.maintenance && maintenancePaise) {
    const monthly = withTax(maintenancePaise, money.profile, issuer, money.maintenance.startsIso);
    // the first bill goes out on the 1st of the month after maintenance starts
    for (const b of months) if (b.monthIso > money.maintenance.startsIso) b.laterPaise += monthly;
  }

  return {
    totalPaise: issuedPaise + toInvoicePaise,
    paidPaise,
    tdsPaise,
    overduePaise,
    overdueDays,
    toInvoicePaise,
    maintenancePaise,
    months,
  };
}

