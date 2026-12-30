// An invoice or a credit note as an email, with its PDF attached (lib/jobs/invoice.ts sends it), drawn as the Doop frame "D7
// Invoice issued". The card lights this invoice against what the project has paid so far; a credit note says what came off
// and what is left. The figures are the document's own.
import type { Totals } from "@/lib/invoices/totals";
import { factsTotal, sheetOf, type SheetFacts } from "@/lib/invoices/sheet";
import { firstName, formatRupees, shortDate } from "@/lib/platform/format";
import { Action, artOf, Attached, Card, Fact, Facts, Letter, Say, Small, type Signed } from "./parts";

export type InvoiceEmailProps = {
  base: string;
  facts: SheetFacts & { number: string };
  /** the client's contact, who can open it in /c; null when they have no address to sign in with */
  contact: { name: string; email: string } | null;
  /** the whole project before this invoice is paid, when the price is fixed */
  project: Totals | null;
  icon: string | null;
  sign: Signed;
  url: string;
  pdf: { name: string; bytes: number };
};

/** A sentence that ends in a name, which may bring its own full stop ("Pvt. Ltd."). */
const ending = (s: string) => (s.endsWith(".") ? s : `${s}.`);

export const invoiceSubject = (f: InvoiceEmailProps["facts"]) => `${f.kind === "credit" ? "Credit note" : "Invoice"} ${f.number} for ${formatRupees(factsTotal(f))}`;

export function PayTo({ payTo }: { payTo: SheetFacts["payTo"] }) {
  return (
    <Facts heading={payTo.upi ? "Pay by bank transfer or UPI" : "Pay by bank transfer"}>
      <Fact label="Name" value={payTo.accountName} />
      <Fact label="Bank" value={payTo.bank} />
      <Fact label="Account" value={payTo.account} />
      <Fact label="IFSC" value={payTo.ifsc} />
      {payTo.upi && <Fact label="UPI" value={payTo.upi} />}
    </Facts>
  );
}

export default function InvoiceEmail({ base, facts: f, contact, project, icon, sign, url, pdf }: InvoiceEmailProps) {
  const totalPaise = factsTotal(f);
  const total = formatRupees(totalPaise);
  const action = contact && { label: f.kind === "credit" ? "Open your invoices" : "Open the invoice", url, note: `${firstName(contact.name)} can sign in with ${contact.email}.` };

  if (f.against) {
    const { number, totalPaise: was, creditedPaise, paidPaise, owedPaise, dueIso } = f.against;
    const left = owedPaise > 0 ? `${formatRupees(owedPaise)} is left to pay on it, still due ${shortDate(dueIso)}.` : "There is nothing left to pay on it.";
    return (
      <Letter base={base} preview={`${left} The PDF is attached.`} about={f.to.name} statement={`${total} off ${number}.`} lead={`${ending(`Credit note ${f.number} for ${f.to.name}`)} ${left}`} signature={sign}>
        <Card base={base} name={f.number} sub={`Off invoice ${number}`} fields={[["Credited", formatRupees(creditedPaise)], ["Paid", formatRupees(paidPaise)], ["Left to pay", formatRupees(owedPaise)]]} icon={icon} art={artOf(base, was > 0 ? paidPaise / was : 0, was > 0 ? creditedPaise / was : 1)} />
        {f.note && <Say gap={36}>{f.note}</Say>}
        <Facts>
          <Fact label={`Invoice ${number}`} value={formatRupees(was)} tone="item" />
          <Fact label="Credited" value={formatRupees(creditedPaise)} tone="item" />
          {paidPaise > 0 && <Fact label="Paid" value={formatRupees(paidPaise)} tone="item" />}
          <Fact label="Left to pay" value={formatRupees(owedPaise)} tone="total" />
        </Facts>
        {action && <Action {...action} />}
        <Attached base={base} {...pdf} />
      </Letter>
    );
  }

  const due = f.dueIso ? shortDate(f.dueIso) : "";
  const whole = project && project.totalPaise > 0 ? project : null;
  const fields = whole
    ? ([["Paid so far", formatRupees(whole.paidPaise)], ["This invoice", total], ["Due", due]] as const)
    : ([["Total", total], ["Due", due], ...(f.to.poNumber ? [["Your PO", f.to.poNumber] as const] : [])] as const);
  return (
    <Letter base={base} preview={`${f.lines[0]?.description ?? f.title}. Due ${due}. The PDF is attached.`} about={f.to.name} statement={`${total},\ndue ${due}.`} lead={`${ending(`Invoice ${f.number} for ${f.to.name}`)} The PDF is attached.`} signature={sign}>
      <Card base={base} name={f.number} sub={f.lines[0]?.description ?? f.title} fields={fields} icon={icon} art={whole ? artOf(base, whole.paidPaise / whole.totalPaise, totalPaise / whole.totalPaise) : artOf(base, 0, 1)} />
      <Facts>
        {f.lines.map((l, i) => (
          <Fact key={i} label={l.description} value={formatRupees(l.amountPaise)} tone="item" />
        ))}
        {f.to.poNumber && <Fact label="Your PO" value={f.to.poNumber} />}
        <Fact label="Total" value={total} tone="total" />
      </Facts>
      <Small>{sheetOf(f).foot}</Small>
      <PayTo payTo={f.payTo} />
      <Say gap={12}>Put {f.number} in the reference, then reply with the UTR so we can match it. If you deduct TDS, pay the rest and send us the TDS certificate when you have it.</Say>
      {action && <Action {...action} />}
      <Attached base={base} {...pdf} />
    </Letter>
  );
}
