// /admin/analytics, worked out. Everything starts from the request: a period is the requests that came in during it, and
// what each one has become since, so the steps always compare the same projects. Money that came in is the one thing
// counted by its own day (`paidByMonth`). Pure; lib/analytics/load.ts reads the database.
import type { InvoiceRecord } from "@/lib/invoices/record";
import { yearLabel, yearOf } from "@/lib/invoices/number";
import { isUnpaid, owed } from "@/lib/invoices/status";
import { daysBetween } from "@/lib/platform/format";

/** One request and how far it got. Money is 0 until there is some. */
export type Deal = {
  projectId: string;
  source: string;
  askedIso: string;
  /** the first version we sent, and what the newest one comes to */
  proposedIso: string | null;
  proposedPaise: number;
  signedIso: string | null;
  signedPaise: number;
};

export type Money = { invoicedPaise: number; paidPaise: number };

/** What each project has been invoiced, less its credit notes, and has paid, the TDS they held back counted in, as on Invoices. */
export function moneyOf(invoices: readonly InvoiceRecord[]): Map<string, Money> {
  const by = new Map<string, Money>();
  for (const i of invoices) {
    if (i.kind !== "invoice" || !i.number) continue;
    const was = by.get(i.project.id) ?? { invoicedPaise: 0, paidPaise: 0 };
    by.set(i.project.id, { invoicedPaise: was.invoicedPaise + i.totalPaise - i.creditedPaise, paidPaise: was.paidPaise + i.receivedPaise + i.tdsPaise });
  }
  return by;
}

export const steps = ["proposal", "signed", "invoiced", "paid"] as const;
export type Step = (typeof steps)[number];
export const stepName: Record<Step, string> = { proposal: "Proposal", signed: "Signed", invoiced: "Invoiced", paid: "Paid" };
export type Tally = { requests: number } & Record<Step, { count: number; paise: number }>;

/** How many of `deals` got to each step, and the money there. */
export function tally(deals: readonly Deal[], money: ReadonlyMap<string, Money>): Tally {
  const step = (paise: (d: Deal) => number | null) => {
    const got = deals.map(paise).filter((p) => p !== null);
    return { count: got.length, paise: got.reduce((sum, p) => sum + p, 0) };
  };
  const some = (paise: number | undefined) => (paise ? paise : null);
  return {
    requests: deals.length,
    proposal: step((d) => (d.proposedIso ? d.proposedPaise : null)),
    signed: step((d) => (d.signedIso ? d.signedPaise : null)),
    invoiced: step((d) => some(money.get(d.projectId)?.invoicedPaise)),
    paid: step((d) => some(money.get(d.projectId)?.paidPaise)),
  };
}

/** `year` null is every year; `month` is "2026-11". */
export type Period = { year: number | null; month: string | null };

export const monthsOf = (year: number): string[] => Array.from({ length: 12 }, (_, i) => (i < 9 ? `${year}-${String(i + 4).padStart(2, "0")}` : `${year + 1}-${String(i - 8).padStart(2, "0")}`));

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthName = (month: string) => MONTHS[Number(month.slice(5)) - 1] ?? month;
/** "Nov", under a bar. */
export const monthShort = (month: string) => monthName(month).slice(0, 3);

/** What the URL asks for, or this year when it asks for nothing real. */
export function parsePeriod(year: unknown, month: unknown, todayIso: string): Period {
  if (year === "all") return { year: null, month: null };
  const asked = typeof year === "string" && /^20\d{2}$/.test(year) ? Number(year) : yearOf(todayIso);
  return { year: asked, month: typeof month === "string" && monthsOf(asked).includes(month) ? month : null };
}

export const inPeriod = (iso: string, p: Period) => (p.month ? iso.startsWith(p.month) : p.year === null || yearOf(iso) === p.year);

/** The financial years with a request or money in them, newest first, and always this one. */
export const yearsWith = (dates: readonly string[], todayIso: string) => [...new Set([yearOf(todayIso), ...dates.map(yearOf)])].sort((a, b) => b - a);

export type Line = { key: string; label: string; tally: Tally };

/** Where the requests came from, most requests first. */
export function bySource(deals: readonly Deal[], money: ReadonlyMap<string, Money>): Line[] {
  return [...new Set(deals.map((d) => d.source))]
    .map((source) => ({ key: source, label: source, tally: tally(deals.filter((d) => d.source === source), money) }))
    .sort((a, b) => b.tally.requests - a.tally.requests || b.tally.paid.paise - a.tally.paid.paise || a.label.localeCompare(b.label));
}

/** One line for each month of a year up to today that had a request, or for each year when the period is all of them. */
export function byTime(deals: readonly Deal[], money: ReadonlyMap<string, Money>, year: number | null): Line[] {
  const lines =
    year === null
      ? [...new Set(deals.map((d) => yearOf(d.askedIso)))].sort((a, b) => b - a).map((y) => ({ key: String(y), label: yearLabel(y), of: deals.filter((d) => yearOf(d.askedIso) === y) }))
      : monthsOf(year).map((m) => ({ key: m, label: monthName(m), of: deals.filter((d) => d.askedIso.startsWith(m)) })).reverse();
  return lines.flatMap(({ of, ...line }) => (of.length ? [{ ...line, tally: tally(of, money) }] : []));
}

export type Bar = { key: string; label: string; paise: number };

/** Money by the day it reached us: a year's months, up to this one, or every year. */
export function paidByMonth(invoices: readonly InvoiceRecord[], year: number | null, todayIso: string): Bar[] {
  const payments = invoices.flatMap((i) => i.payments).map((p) => ({ iso: p.onIso, paise: p.receivedPaise + p.tdsPaise }));
  const sum = (is: (iso: string) => boolean) => payments.reduce((n, p) => n + (is(p.iso) ? p.paise : 0), 0);
  if (year === null) return yearsWith(payments.map((p) => p.iso), todayIso).reverse().map((y) => ({ key: String(y), label: yearLabel(y), paise: sum((iso) => yearOf(iso) === y) }));
  return monthsOf(year).filter((m) => m <= todayIso.slice(0, 7)).map((m) => ({ key: m, label: monthShort(m), paise: sum((iso) => iso.startsWith(m)) }));
}

export type Wait = { count: number; median: number; quickest: number; slowest: number };

/** How many days something took, by the middle one; null when nothing has got there. */
export function waitOf(days: readonly number[]): Wait | null {
  const sorted = [...days].sort((a, b) => a - b);
  const mid = sorted.length / 2;
  const upper = sorted[Math.floor(mid)];
  const lower = sorted[Math.ceil(mid) - 1];
  if (upper === undefined || lower === undefined) return null;
  return { count: sorted.length, median: (upper + lower) / 2, quickest: sorted[0] ?? 0, slowest: sorted.at(-1) ?? 0 };
}

export const waitsOf = (deals: readonly Deal[]) => ({
  proposal: waitOf(deals.flatMap((d) => (d.proposedIso ? [daysBetween(d.askedIso, d.proposedIso)] : []))),
  signed: waitOf(deals.flatMap((d) => (d.signedIso ? [daysBetween(d.askedIso, d.signedIso)] : []))),
});

export const daysLabel = (n: number) => (n === 0 ? "Same day" : `${n} ${n === 1 ? "day" : "days"}`);

/** Below this many, a percentage moves too much with each project to say anything, so the count stands alone. */
export const ENOUGH = 20;
export const share = (part: number, whole: number): string => (whole >= ENOUGH ? `${Math.round((part / whole) * 100)}% of requests` : `of ${whole}`);

export type Owing = { clientId: string; clientName: string; owedPaise: number; overduePaise: number; invoices: number; projectId: string };

/** Who still owes us, most first. Now, whatever period is shown. */
export function owing(invoices: readonly InvoiceRecord[]): Owing[] {
  const by = new Map<string, Owing>();
  for (const i of invoices) {
    if (i.kind !== "invoice" || !isUnpaid(i.state)) continue;
    const { clientId, clientName, id } = i.project;
    const was = by.get(clientId) ?? { clientId, clientName, owedPaise: 0, overduePaise: 0, invoices: 0, projectId: id };
    by.set(clientId, { ...was, owedPaise: was.owedPaise + owed(i), overduePaise: was.overduePaise + (i.state === "overdue" ? owed(i) : 0), invoices: was.invoices + 1 });
  }
  return [...by.values()].sort((a, b) => b.owedPaise - a.owedPaise);
}
