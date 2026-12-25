// What is still owed on an invoice and where that leaves it. Worked out each time from its total, its credit notes
// and the money recorded against it, never stored. TDS counts as paid: the client sends it to the tax office for us.
import { linesTotal, type SheetFacts } from "./sheet";

export type InvoiceState = "draft" | "issued" | "part" | "overdue" | "paid" | "credited";

export const paymentMethods = ["NEFT", "RTGS", "IMPS", "UPI", "Cheque", "Cash"] as const;
export type PaymentMethod = (typeof paymentMethods)[number];

export type Settled = { totalPaise: number; creditedPaise: number; receivedPaise: number; tdsPaise: number };

/** What the client still has to pay. */
export const owed = (s: Settled): number => s.totalPaise - s.creditedPaise - s.receivedPaise - s.tdsPaise;

/** `dueIso` is null on a draft. */
export function stateOf(s: Settled & { dueIso: string | null }, todayIso: string): InvoiceState {
  if (s.dueIso === null) return "draft";
  const paid = s.receivedPaise + s.tdsPaise;
  if (owed(s) <= 0) return paid > 0 ? "paid" : "credited";
  if (s.dueIso < todayIso) return "overdue";
  return paid > 0 ? "part" : "issued";
}

export const stateLabel: Record<InvoiceState, string> = { draft: "Draft", issued: "Issued", part: "Part paid", overdue: "Overdue", paid: "Paid", credited: "Credited" };

/** Money is still expected on it. */
export const isUnpaid = (state: InvoiceState) => state === "issued" || state === "part" || state === "overdue";

/** The rates a client can be set to, in percent; 0 is a client who holds nothing back, and null is not known yet. */
export const knownRates = [0, 1, 2, 10] as const;
export const tdsRates = [null, ...knownRates] as const;
export type TdsRate = (typeof tdsRates)[number];

/** Out of the database, where it is any integer. */
export const tdsRate = (pct: number | null | undefined): TdsRate => tdsRates.find((r) => r === pct) ?? null;

export const tdsLabel = (pct: TdsRate) => (pct === null ? "Not set" : pct === 0 ? "None" : `${pct}%`);

/** What they should hold back on `paise`, to the rupee as TDS is paid; null while the rate isn't known. */
export const tdsOn = (paise: number, pct: TdsRate): number | null => (pct === null ? null : Math.round((paise * pct) / 10_000) * 100);

/** What they should still hold back: on the fee before tax less its credit notes, less what they already have. */
export function tdsLeft(s: Settled & { tdsPct: TdsRate; facts: Pick<SheetFacts, "lines"> }): number | null {
  const whole = tdsOn(linesTotal(s.facts.lines) - s.creditedPaise, s.tdsPct);
  return whole === null ? null : Math.min(Math.max(0, whole - s.tdsPaise), Math.max(0, owed(s)));
}
