// What an invoice or a credit note says, line by line. The page in /admin and the PDF both draw `sheetOf`'s answer, so
// the crew checks the same words the client gets. The facts are frozen on the invoice when it is issued; a draft's are
// read from Settings and the client's billing details as they are now. Pure.
import { exactRupees } from "@/lib/platform/format";
import { gstRegistered } from "@/lib/platform/tax";
import type { Kind } from "./number";

export type InvoiceLine = { description: string; amountPaise: number };

export type SheetFacts = {
  kind: Kind;
  title: string;
  /** null on a draft */
  number: string | null;
  issuedIso: string;
  /** null on a credit note */
  dueIso: string | null;
  from: { tradingAs: string; legalName: string; phone: string; email: string; address: string; vendorCode: string };
  to: { name: string; email: string; address: string; gstin: string; poNumber: string };
  lines: InvoiceLine[];
  /** none while Blank isn't registered; the fixtures' sample issuer is */
  tax: { label: string; paise: number }[];
  payTo: { bank: string; accountName: string; account: string; ifsc: string; upi: string };
  /** a paragraph per line; the reason, on a credit note */
  note: string;
  /** the invoice a credit note is against, as it stands with this credit counted */
  against: { number: string; issuedIso: string; dueIso: string; title: string; totalPaise: number; creditedPaise: number; paidPaise: number; owedPaise: number } | null;
  /** made-up details, which the sheet says */
  sample?: true;
};

export const linesTotal = (lines: readonly InvoiceLine[]) => lines.reduce((sum, l) => sum + l.amountPaise, 0);
export const factsTotal = (f: Pick<SheetFacts, "lines" | "tax">) => linesTotal(f.lines) + f.tax.reduce((sum, t) => sum + t.paise, 0);

export type SheetLine = { text: string; strong?: true; underline?: true };
export type Sheet = {
  title: string | null;
  meta: string[];
  from: SheetLine[];
  to: SheetLine[];
  rows: { what: string; price: string }[];
  sums: { label: string; amount: string }[];
  total: { label: string; amount: string };
  /** the bank details, or the invoice a credit note is against */
  left: { heading: string; lines: string[]; after: string | null };
  note: string[];
  foot: string;
};

/** 21/12/2026 */
const slashed = (iso: string) => iso.split("-").reverse().join("/");
const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);
const labelled = (label: string, value: string) => (value ? [`${label}: ${value}`] : []);

export function sheetOf(f: SheetFacts): Sheet {
  const credit = f.kind === "credit";
  const number = f.number ?? "Draft";
  const { from, to, payTo, against } = f;
  const [street = "", ...more] = lines(from.address);
  const text = (t: string): SheetLine => ({ text: t });
  return {
    title: credit ? "Credit note" : null,
    meta: credit
      ? [`Credit note no: ${number}`, `Issue date: ${slashed(f.issuedIso)}`, ...(against ? [`Against: ${against.number}`] : [])]
      : [`Invoice no: ${number}`, `Issue date: ${slashed(f.issuedIso)}`, ...(f.dueIso ? [`Due date: ${slashed(f.dueIso)}`] : [])],
    from: [
      { text: from.tradingAs || from.legalName, strong: true },
      ...[
        ...(from.tradingAs && from.tradingAs !== from.legalName ? labelled("Contact", from.legalName) : []),
        ...labelled("Phone", from.phone),
        ...labelled("Email", from.email),
        ...labelled("Address", street),
        ...more,
        ...labelled("Vendor code", from.vendorCode),
      ].map(text),
    ],
    to: [
      ...(to.name ? [text(to.name)] : []),
      ...(to.email ? [{ text: to.email, underline: true } as const] : []),
      ...[...lines(to.address), ...labelled("GSTIN", to.gstin), ...labelled("PO", to.poNumber)].map(text),
    ],
    rows: f.lines.map((l) => ({ what: l.description, price: exactRupees(l.amountPaise) })),
    sums: [{ label: "Subtotal", amount: exactRupees(linesTotal(f.lines)) }, ...f.tax.map((t) => ({ label: t.label, amount: exactRupees(t.paise) }))],
    total: { label: credit ? "Credit" : "Total", amount: exactRupees(factsTotal(f)) },
    left: against
      ? {
          heading: "Against invoice",
          lines: [
            `${against.number}, issued ${slashed(against.issuedIso)}`,
            against.title,
            `Invoiced: ${exactRupees(against.totalPaise)}`,
            `Credited: ${exactRupees(against.creditedPaise)}`,
            ...(against.paidPaise > 0 ? [`Paid: ${exactRupees(against.paidPaise)}`] : []),
            `Now payable: ${exactRupees(against.owedPaise)}`,
          ],
          after: against.owedPaise > 0 ? `Due date stays ${slashed(against.dueIso)}` : null,
        }
      : {
          heading: "Payment details",
          lines: [...lines(payTo.bank), ...labelled("Name", payTo.accountName), ...labelled("Account", payTo.account), ...labelled("IFSC", payTo.ifsc), ...labelled("UPI", payTo.upi)],
          after: "Please reference the invoice number",
        },
    note: lines(f.note),
    foot: f.sample
      ? "Sample with made-up details. Not an invoice."
      : gstRegistered
        ? ""
        : credit
          ? "Supplier is not registered under GST. No GST is charged or reversed."
          : "Supplier is not registered under GST. This is not a tax invoice.",
  };
}

export type Missing = { where: "business" | "billing" | "invoice"; text: string };

/** What stops a draft from being issued, for the crew to fix. Empty when it can go. */
export function missingFrom(f: SheetFacts): Missing[] {
  const out: Missing[] = [];
  const need = (where: Missing["where"], text: string, ok: string | boolean) => void (ok || out.push({ where, text }));
  need("business", "Your legal name", f.from.legalName);
  need("business", "Your address", f.from.address);
  need("business", "Your bank account", Boolean(f.payTo.bank && f.payTo.accountName && f.payTo.account && f.payTo.ifsc));
  need("billing", "The name on their invoice", f.to.name);
  need("billing", "Their address", f.to.address);
  need("billing", "An email to send it to", f.to.email);
  need("invoice", "A line with an amount", f.lines.length > 0 && f.lines.every((l) => l.description.trim() && l.amountPaise > 0));
  return out;
}
