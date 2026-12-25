// An invoice or a credit note as an email, with its PDF attached (lib/jobs/invoice.ts sends it). The invoice is the Doop
// frame "E6 Invoice issued"; a credit note says what came off and what is left. The figures are the document's own.
import { Section, Text } from "react-email";
import { factsTotal, sheetOf, type SheetFacts } from "@/lib/invoices/sheet";
import { firstName, formatRupees, shortDate } from "@/lib/platform/format";
import { Attached, Fact, Facts, MoneyEmail, small, text } from "./parts";

export type InvoiceEmailProps = {
  facts: SheetFacts & { number: string };
  /** the client's contact, who can open it in /c; null when they have no address to sign in with */
  contact: { name: string; email: string } | null;
  /** the crew member who issued it */
  from: string;
  url: string;
  pdf: { name: string; bytes: number };
};

/** A sentence that ends in a name, which may bring its own full stop ("Pvt. Ltd."). */
const ending = (s: string) => (s.endsWith(".") ? s : `${s}.`);

export const invoiceSubject = (f: InvoiceEmailProps["facts"]) => `${f.kind === "credit" ? "Credit note" : "Invoice"} ${f.number} for ${formatRupees(factsTotal(f))}`;

export default function InvoiceEmail({ facts: f, contact, from, url, pdf }: InvoiceEmailProps) {
  const total = formatRupees(factsTotal(f));
  const action = contact && { label: f.kind === "credit" ? "Open your invoices" : "Open the invoice", url, note: `${firstName(contact.name)} can sign in with ${contact.email}.` };
  const foot = `Questions about this ${f.kind === "credit" ? "credit note" : "invoice"}? Reply here and it reaches ${from}.`;

  if (f.against) {
    const { number, totalPaise, creditedPaise, paidPaise, owedPaise, dueIso } = f.against;
    const left = owedPaise > 0 ? `${formatRupees(owedPaise)} is left to pay on it, still due ${shortDate(dueIso)}.` : "There is nothing left to pay on it.";
    return (
      <MoneyEmail preview={`${left} The PDF is attached.`} title={`${total} off ${number}`} sub={ending(`Credit note ${f.number} for ${f.to.name}`)} action={action} foot={foot}>
        <Text style={{ ...text, marginTop: 24 }}>{f.note}</Text>
        <Facts>
          <Fact label={`Invoice ${number}`} value={formatRupees(totalPaise)} tone="item" />
          <Fact label="Credited" value={formatRupees(creditedPaise)} tone="item" />
          {paidPaise > 0 && <Fact label="Paid" value={formatRupees(paidPaise)} tone="item" />}
        </Facts>
        <Section style={{ marginTop: 16 }}>
          <Fact label="Left to pay" value={formatRupees(owedPaise)} tone="total" />
        </Section>
        <Text style={{ ...small, marginTop: 8 }}>{owedPaise > 0 ? `Still due ${shortDate(dueIso)}.` : "There is nothing left to pay on it."}</Text>
        <Attached {...pdf} />
      </MoneyEmail>
    );
  }

  const { payTo } = f;
  const due = f.dueIso ? shortDate(f.dueIso) : "";
  return (
    <MoneyEmail preview={`${f.lines[0]?.description ?? f.title}. Due ${due}. The PDF is attached.`} title={`${total}, due ${due}`} sub={ending(`Invoice ${f.number} for ${f.to.name}`)} action={action} foot={foot}>
      <Facts>
        {f.lines.map((l, i) => (
          <Fact key={i} label={l.description} value={formatRupees(l.amountPaise)} tone="item" />
        ))}
        {f.to.poNumber && <Fact label="Your PO" value={f.to.poNumber} />}
      </Facts>
      <Section style={{ marginTop: 16 }}>
        <Fact label="Total" value={total} tone="total" />
      </Section>
      <Text style={{ ...small, marginTop: 8 }}>{sheetOf(f).foot}</Text>
      <Facts heading={payTo.upi ? "Pay by bank transfer or UPI" : "Pay by bank transfer"}>
        <Fact label="Name" value={payTo.accountName} />
        <Fact label="Bank" value={payTo.bank} />
        <Fact label="Account" value={payTo.account} />
        <Fact label="IFSC" value={payTo.ifsc} />
        {payTo.upi && <Fact label="UPI" value={payTo.upi} />}
      </Facts>
      <Text style={text}>
        Put {f.number} in the reference, then reply with the UTR so we can match it. If you deduct TDS, pay the rest and send us the TDS certificate when you have it.
      </Text>
      <Attached {...pdf} />
    </MoneyEmail>
  );
}
