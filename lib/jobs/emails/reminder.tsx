// "This invoice is unpaid", with its PDF attached again (lib/jobs/remind.ts sends it): the day before it is due, or once it is
// late. The figures are what is owed as it goes, not what the PDF says, since part of it may have been paid or credited.
import { Section, Text } from "react-email";
import { tdsLine } from "@/lib/invoices/list";
import type { InvoiceRecord } from "@/lib/invoices/record";
import { owed } from "@/lib/invoices/status";
import { daysBetween, firstName, formatRupees, shortDate } from "@/lib/platform/format";
import { Attached, Fact, Facts, MoneyEmail, small, text } from "./parts";

export type ReminderEmailProps = {
  invoice: InvoiceRecord & { number: string; dueIso: string };
  todayIso: string;
  /** the client's contact, who can open it in /c; null when they have no address to sign in with */
  contact: { name: string; email: string } | null;
  from: string;
  url: string;
  pdf: { name: string; bytes: number };
};

const when = (dueIso: string, todayIso: string) => {
  const days = daysBetween(todayIso, dueIso);
  return days > 1 ? `is due on ${shortDate(dueIso)}` : days === 1 ? "is due tomorrow" : days === 0 ? "is due today" : `was due on ${shortDate(dueIso)}`;
};

export const reminderSubject = ({ invoice: i, todayIso }: Pick<ReminderEmailProps, "invoice" | "todayIso">) => `${formatRupees(owed(i))} on invoice ${i.number} ${when(i.dueIso, todayIso)}`;

export default function ReminderEmail({ invoice: i, todayIso, contact, from, url, pdf }: ReminderEmailProps) {
  const left = formatRupees(owed(i));
  const { payTo } = i.facts;
  const paid = i.receivedPaise + i.tdsPaise;
  const tds = tdsLine(i);
  return (
    <MoneyEmail
      preview={`Invoice ${i.number}, ${i.title}. The PDF is attached.`}
      title={`${left} ${when(i.dueIso, todayIso)}`}
      sub={`Invoice ${i.number}, ${i.title}`}
      action={contact && { label: "Open your invoices", url, note: `${firstName(contact.name)} can sign in with ${contact.email}.` }}
      foot={`Paid it already? Reply with the UTR and ${from} will match it.`}
    >
      <Facts>
        <Fact label={`Invoice ${i.number}`} value={formatRupees(i.totalPaise)} tone="item" />
        {i.creditedPaise > 0 && <Fact label="Credited" value={formatRupees(i.creditedPaise)} tone="item" />}
        {paid > 0 && <Fact label={i.tdsPaise > 0 ? "Paid, TDS included" : "Paid"} value={formatRupees(paid)} tone="item" />}
      </Facts>
      <Section style={{ marginTop: 16 }}>
        <Fact label="Left to pay" value={left} tone="total" />
      </Section>
      {tds && <Text style={{ ...small, marginTop: 8 }}>{tds}</Text>}
      <Facts heading={payTo.upi ? "Pay by bank transfer or UPI" : "Pay by bank transfer"}>
        <Fact label="Name" value={payTo.accountName} />
        <Fact label="Bank" value={payTo.bank} />
        <Fact label="Account" value={payTo.account} />
        <Fact label="IFSC" value={payTo.ifsc} />
        {payTo.upi && <Fact label="UPI" value={payTo.upi} />}
      </Facts>
      <Text style={text}>Put {i.number} in the reference, then reply with the UTR so we can match it.</Text>
      <Attached {...pdf} />
    </MoneyEmail>
  );
}
