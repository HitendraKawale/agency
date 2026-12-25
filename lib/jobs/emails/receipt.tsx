// "We got your payment", 10 seconds or more after the crew recorded it (lib/jobs/receipt.ts sends it), drawn as the Doop
// frame "E7 Payment received".
import { Section, Text } from "react-email";
import type { PaymentRecord } from "@/lib/invoices/record";
import type { Totals } from "@/lib/invoices/totals";
import { firstName, formatRupees, shortDate } from "@/lib/platform/format";
import { Fact, Facts, MoneyEmail, small, text } from "./parts";

export type ReceiptEmailProps = {
  number: string;
  paid: Pick<PaymentRecord, "receivedPaise" | "tdsPaise" | "onIso" | "method" | "reference">;
  /** the invoice's total less its credit notes, and what is left of it after this payment */
  invoicePaise: number;
  /** what else has been paid on it, TDS included */
  otherPaise: number;
  owedPaise: number;
  dueIso: string;
  /** the whole project, when the price is fixed */
  project: Totals | null;
  contact: { name: string; email: string } | null;
  from: string;
  url: string;
};

export const receiptSubject = ({ paid, number }: Pick<ReceiptEmailProps, "paid" | "number">) => (paid.receivedPaise > 0 ? `Got your payment of ${formatRupees(paid.receivedPaise)}` : `TDS noted on ${number}`);

export default function ReceiptEmail({ number, paid, invoicePaise, otherPaise, owedPaise, dueIso, project, contact, from, url }: ReceiptEmailProps) {
  const { receivedPaise, tdsPaise, onIso, method, reference } = paid;
  const projectPaise = project && project.totalPaise - project.paidPaise;
  const left =
    owedPaise > 0 ? `${formatRupees(owedPaise)} is left on ${number}, due ${shortDate(dueIso)}.` : projectPaise === 0 ? `${number} is paid in full, and so is the project.` : `${number} is paid in full.`;
  return (
    <MoneyEmail
      preview={`${left}${tdsPaise ? ` ${formatRupees(tdsPaise)} TDS noted.` : ""}`}
      title={receivedPaise > 0 ? `We got ${formatRupees(receivedPaise)}` : `${formatRupees(tdsPaise)} TDS noted`}
      sub={`${method} on ${shortDate(onIso)}${reference ? `, reference ${reference}` : ""}. Thank you${contact ? `, ${firstName(contact.name)}` : ""}.`}
      action={contact && { label: "See all payments", url, note: `${firstName(contact.name)} can sign in with ${contact.email}.` }}
      foot={`Something here looks wrong? Reply and ${from} will check it against the bank statement.`}
    >
      <Facts>
        <Fact label={`Invoice ${number}`} value={formatRupees(invoicePaise)} tone="item" />
        {otherPaise > 0 && <Fact label="Other payments" value={formatRupees(otherPaise)} tone="item" />}
        {tdsPaise > 0 && <Fact label="TDS deducted" value={formatRupees(tdsPaise)} tone="item" />}
      </Facts>
      <Section style={{ marginTop: 16 }}>
        <Fact label="Received" value={formatRupees(receivedPaise)} tone="total" />
      </Section>
      {tdsPaise > 0 && <Text style={{ ...small, marginTop: 8 }}>We count the TDS as paid. Send us the TDS certificate when you have it.</Text>}
      {project && projectPaise !== null && (
        <Facts heading="What's left">
          <Fact label="Project total" value={formatRupees(project.totalPaise)} />
          <Fact label="Paid, TDS included" value={formatRupees(project.paidPaise)} />
          <Fact label="Left to pay" value={formatRupees(projectPaise)} tone="total" />
        </Facts>
      )}
      <Text style={project ? text : { ...text, marginTop: 24 }}>{left}</Text>
    </MoneyEmail>
  );
}
