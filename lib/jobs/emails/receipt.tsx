// "We got ₹1,70,520", 10 seconds or more after the crew recorded it (lib/jobs/receipt.ts sends it), drawn as the Doop frame
// "D8 Payment receipt": the card says what is left, and lights this payment against what the project had paid before.
import type { PaymentRecord } from "@/lib/invoices/record";
import type { Totals } from "@/lib/invoices/totals";
import { firstName, formatRupees, shortDate } from "@/lib/platform/format";
import { Action, artOf, Card, Fact, Facts, Letter, Say, Small, type Signed } from "./parts";

export type ReceiptEmailProps = {
  base: string;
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
  clientName: string;
  icon: string | null;
  sign: Signed;
  url: string;
};

export const receiptSubject = ({ paid, number }: Pick<ReceiptEmailProps, "paid" | "number">) => (paid.receivedPaise > 0 ? `Got your payment of ${formatRupees(paid.receivedPaise)}` : `TDS noted on ${number}`);

export default function ReceiptEmail({ base, number, paid, invoicePaise, otherPaise, owedPaise, dueIso, project, contact, clientName, icon, sign, url }: ReceiptEmailProps) {
  const { receivedPaise, tdsPaise, onIso, method, reference } = paid;
  const projectPaise = project && project.totalPaise - project.paidPaise;
  const left =
    owedPaise > 0 ? `${formatRupees(owedPaise)} is left on ${number}, due ${shortDate(dueIso)}.` : projectPaise === 0 ? `${number} is paid in full, and so is the project.` : `${number} is paid in full.`;
  const now = receivedPaise + tdsPaise;
  const art = project && project.totalPaise > 0 ? artOf(base, (project.paidPaise - now) / project.totalPaise, now / project.totalPaise) : artOf(base, otherPaise / Math.max(1, invoicePaise), now / Math.max(1, invoicePaise));
  return (
    <Letter
      base={base}
      preview={`${left}${tdsPaise ? ` ${formatRupees(tdsPaise)} TDS noted.` : ""}`}
      about={clientName}
      statement={receivedPaise > 0 ? `We got ${formatRupees(receivedPaise)}.` : `${formatRupees(tdsPaise)} TDS noted.`}
      lead={`${method} on ${shortDate(onIso)}${reference ? `, reference ${reference}` : ""}. Thank you${contact ? `, ${firstName(contact.name)}` : ""}.`}
      signature={sign}
    >
      <Card
        base={base}
        name={owedPaise > 0 ? formatRupees(owedPaise) : "Paid in full"}
        sub={owedPaise > 0 ? `Left on ${number}, due ${shortDate(dueIso)}` : projectPaise === 0 ? `${number}, and the whole project` : number}
        fields={[["Received", formatRupees(receivedPaise)], ...(tdsPaise > 0 ? [["TDS, as paid", formatRupees(tdsPaise)] as const] : []), ["Left to pay", formatRupees(owedPaise)]]}
        icon={icon}
        art={art}
      />
      <Facts>
        <Fact label={`Invoice ${number}`} value={formatRupees(invoicePaise)} tone="item" />
        {otherPaise > 0 && <Fact label="Other payments" value={formatRupees(otherPaise)} tone="item" />}
        {tdsPaise > 0 && <Fact label="TDS deducted" value={formatRupees(tdsPaise)} tone="item" />}
        <Fact label="Received" value={formatRupees(receivedPaise)} tone="total" />
      </Facts>
      {tdsPaise > 0 && <Small>We count the TDS as paid. Send us the TDS certificate when you have it.</Small>}
      {project && projectPaise !== null && (
        <Facts heading="The whole project">
          <Fact label="Project total" value={formatRupees(project.totalPaise)} />
          <Fact label="Paid, TDS included" value={formatRupees(project.paidPaise)} />
          <Fact label="Left to pay" value={formatRupees(projectPaise)} tone="total" />
        </Facts>
      )}
      <Say gap={24}>{left}</Say>
      {contact && <Action label="See all payments" url={url} note={`${firstName(contact.name)} can sign in with ${contact.email}.`} />}
    </Letter>
  );
}
