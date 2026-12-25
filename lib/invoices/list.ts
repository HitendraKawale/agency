// /admin/invoices: which invoices a view shows, how they are grouped, and what a row says. Pure.
import type { GlyphState } from "@/components/platform/status-glyph";
import { daysBetween, formatRupees, shortDate } from "@/lib/platform/format";
import { yearOf } from "./number";
import type { InvoiceRecord } from "./record";
import { isUnpaid, owed, tdsLeft, type InvoiceState } from "./status";

export const invoiceViews = [
  { id: "all", label: "All" },
  { id: "unpaid", label: "Unpaid" },
  { id: "credit", label: "Credit notes" },
] as const;
export type InvoiceView = (typeof invoiceViews)[number]["id"];
export const parseInvoiceView = (v: string | string[] | undefined): InvoiceView => invoiceViews.find((x) => x.id === v)?.id ?? "all";

export const stateGlyph: Record<InvoiceState, GlyphState> = { draft: "draft", issued: "issued", part: "active", overdue: "overdue", paid: "paid", credited: "closed" };

const order: InvoiceState[] = ["draft", "issued", "part", "overdue", "paid", "credited"];

export type InvoiceGroup = { state: InvoiceState; rows: InvoiceRecord[]; totalPaise: number };

/** The figure on a row: what is still owed, or what the invoice came to once nothing is. */
export const amountOf = (i: InvoiceRecord) => (isUnpaid(i.state) ? owed(i) : i.state === "paid" ? i.totalPaise - i.creditedPaise : i.totalPaise);

const lastPaid = (i: InvoiceRecord) => i.payments.at(-1)?.onIso ?? null;

/** The day a row is sorted by: soonest due first while money is owed, newest first otherwise. */
function compare(a: InvoiceRecord, b: InvoiceRecord): number {
  if (isUnpaid(a.state)) return (a.dueIso ?? "").localeCompare(b.dueIso ?? "") || a.id - b.id;
  return (lastPaid(b) ?? b.issuedIso ?? b.createdIso).localeCompare(lastPaid(a) ?? a.issuedIso ?? a.createdIso) || b.id - a.id;
}

const isOpen = (i: InvoiceRecord) => i.state === "draft" || isUnpaid(i.state);
const yearOfInvoice = (i: InvoiceRecord) => yearOf(i.issuedIso ?? i.createdIso);

/** The financial years there is something in, newest first; always this one. */
export const yearsOf = (invoices: readonly InvoiceRecord[], todayIso: string) => [...new Set([yearOf(todayIso), ...invoices.map(yearOfInvoice)])].sort((a, b) => b - a);

/**
 * All is a financial year's invoices, and this year's includes whatever is still open from before. Unpaid is every
 * year's. Credit notes are a list of their own; on the others, an invoice says what was credited on it.
 */
export function buildInvoices(invoices: readonly InvoiceRecord[], view: InvoiceView, year: number, todayIso: string): InvoiceGroup[] {
  const shown = invoices.filter((i) => {
    const inYear = yearOfInvoice(i) === year || (year === yearOf(todayIso) && isOpen(i));
    if (view === "credit") return i.kind === "credit" && inYear;
    return i.kind === "invoice" && (view === "unpaid" ? isUnpaid(i.state) : inYear);
  });
  return order.flatMap((state) => {
    const rows = shown.filter((i) => i.state === state).sort(compare);
    return rows.length ? [{ state, rows, totalPaise: rows.reduce((sum, i) => sum + amountOf(i), 0) }] : [];
  });
}

/** The figures over the list. TDS is by the day it was paid, which is how the client's certificate counts it. */
export function figuresOf(invoices: readonly InvoiceRecord[], year: number) {
  const unpaid = invoices.filter((i) => i.kind === "invoice" && isUnpaid(i.state));
  const sum = (list: readonly InvoiceRecord[]) => list.reduce((n, i) => n + owed(i), 0);
  return {
    unpaidPaise: sum(unpaid),
    overduePaise: sum(unpaid.filter((i) => i.state === "overdue")),
    tdsPaise: invoices.flatMap((i) => i.payments).reduce((n, p) => n + (yearOf(p.onIso) === year ? p.tdsPaise : 0), 0),
  };
}

export const daysLate = (i: Pick<InvoiceRecord, "dueIso">, todayIso: string) => {
  const days = i.dueIso ? Math.max(0, daysBetween(i.dueIso, todayIso)) : 0;
  return `${days} ${days === 1 ? "day" : "days"} late`;
};

/** After the number: whose it is, what it bills, and what has happened to it. */
export function factsLine(i: InvoiceRecord, todayIso: string): string {
  const facts = [`${i.project.clientName} · ${i.title}`];
  const paid = i.receivedPaise + i.tdsPaise;
  if (i.against) facts.push(`against ${i.against.number}`);
  if (i.creditedPaise && i.state !== "credited") facts.push(`less ${formatRupees(i.creditedPaise)} credit ${i.credits.length === 1 ? "note" : "notes"}`);
  if (isUnpaid(i.state) && paid) facts.push(`${formatRupees(paid)} paid`);
  if (i.state === "overdue") facts.push(daysLate(i, todayIso));
  if (i.email === "failed") facts.push("email didn't send");
  return facts.join(", ");
}

/** What a client calls it: "INV-26-27/004, to start". */
export function clientLabel(i: InvoiceRecord): string {
  const what = i.kind === "credit" ? "credit note" : i.paymentId ? i.title.charAt(0).toLowerCase() + i.title.slice(1) : i.title;
  return `${i.number}, ${what}`;
}

/** What they'd pay with their TDS taken off, when we know they hold it. */
export function tdsLine(i: InvoiceRecord): string | null {
  const tds = tdsLeft(i);
  return tds ? `If you deduct ${i.tdsPct}% TDS, pay ${formatRupees(owed(i) - tds)} and send us the certificate.` : null;
}

/** What is due on it and when, to the client: "₹1,00,000 left of ₹2,32,000, due 31 Dec." With their TDS taken off when we know they hold it. */
export function payLine(i: InvoiceRecord): string {
  const left = owed(i);
  const tds = tdsLine(i);
  const due = i.dueIso ? shortDate(i.dueIso) : "";
  return [
    `${formatRupees(left)}${i.state === "part" || i.receivedPaise + i.tdsPaise > 0 ? ` left of ${formatRupees(i.totalPaise - i.creditedPaise)}` : ""}, ${i.state === "overdue" ? `was due ${due}` : `due ${due}`}.`,
    ...(tds ? [tds] : []),
  ].join(" ");
}

/** What they hold back: expected while it is unpaid, and what they did hold back once it is paid. Null while no rate is set. */
export const tdsOf = (i: InvoiceRecord): number | null => (i.kind === "credit" ? 0 : i.state === "paid" || i.state === "credited" ? i.tdsPaise : tdsLeft(i));

export function dateOf(i: InvoiceRecord): string {
  if (i.kind === "credit") return i.issuedIso ? shortDate(i.issuedIso) : "";
  if (i.state === "credited") return "";
  const paid = lastPaid(i);
  if (i.state === "paid" && paid) return `Paid ${shortDate(paid)}`;
  const due = i.dueIso ?? i.facts.dueIso;
  return due ? shortDate(due) : "";
}
