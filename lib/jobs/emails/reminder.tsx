// "This invoice is unpaid", with its PDF attached again (lib/jobs/remind.ts sends it), drawn as the Doop frame "D9 Invoice
// reminder": the day before it is due, or once it is late. The figures are what is owed as it goes, not what the PDF says,
// since part of it may have been paid or credited; the card lights what is still owed.
import { inDays } from "@/lib/changes/change";
import { tdsLine } from "@/lib/invoices/list";
import type { InvoiceRecord } from "@/lib/invoices/record";
import { owed } from "@/lib/invoices/status";
import { daysBetween, firstName, formatRupees, shortDate } from "@/lib/platform/format";
import { Action, artOf, Attached, Card, Fact, Facts, Letter, Say, Small, type Signed } from "./parts";
import { PayTo } from "./invoice";

export type ReminderEmailProps = {
  base: string;
  invoice: InvoiceRecord & { number: string; dueIso: string };
  todayIso: string;
  /** the client's contact, who can open it in /c; null when they have no address to sign in with */
  contact: { name: string; email: string } | null;
  icon: string | null;
  sign: Signed;
  url: string;
  pdf: { name: string; bytes: number };
};

const when = (dueIso: string, todayIso: string) => {
  const days = daysBetween(todayIso, dueIso);
  return days > 1 ? `is due on ${shortDate(dueIso)}` : days === 1 ? "is due tomorrow" : days === 0 ? "is due today" : `was due on ${shortDate(dueIso)}`;
};

export const reminderSubject = ({ invoice: i, todayIso }: Pick<ReminderEmailProps, "invoice" | "todayIso">) => `${formatRupees(owed(i))} on invoice ${i.number} ${when(i.dueIso, todayIso)}`;

export default function ReminderEmail({ base, invoice: i, todayIso, contact, icon, sign, url, pdf }: ReminderEmailProps) {
  const leftPaise = owed(i);
  const left = formatRupees(leftPaise);
  const paid = i.receivedPaise + i.tdsPaise;
  const tds = tdsLine(i);
  const days = daysBetween(todayIso, i.dueIso);
  const whole = Math.max(1, i.totalPaise - i.creditedPaise);
  return (
    <Letter base={base} preview={`Invoice ${i.number}, ${i.title}. The PDF is attached.`} about={i.facts.to.name} statement={`${left} ${when(i.dueIso, todayIso)}.`} lead={`Invoice ${i.number}, ${i.title}. The PDF is attached again.`} signature={sign}>
      <Card
        base={base}
        name={left}
        sub={`Left on ${i.number}`}
        fields={[[days < 0 ? "Was due" : "Due", shortDate(i.dueIso)], days < 0 ? ["Late by", inDays(-days)] : ["Days left", inDays(days)], ["Paid on it", paid > 0 ? formatRupees(paid) : "Nothing yet"]]}
        icon={icon}
        art={artOf(base, paid / whole, leftPaise / whole)}
      />
      <Facts>
        <Fact label={`Invoice ${i.number}`} value={formatRupees(i.totalPaise)} tone="item" />
        {i.creditedPaise > 0 && <Fact label="Credited" value={formatRupees(i.creditedPaise)} tone="item" />}
        {paid > 0 && <Fact label={i.tdsPaise > 0 ? "Paid, TDS included" : "Paid"} value={formatRupees(paid)} tone="item" />}
        <Fact label="Left to pay" value={left} tone="total" />
      </Facts>
      {tds && <Small>{tds}</Small>}
      <PayTo payTo={i.facts.payTo} />
      <Say gap={12}>Put {i.number} in the reference, then reply with the UTR so we can match it.</Say>
      {contact && <Action label="Open your invoices" url={url} note={`${firstName(contact.name)} can sign in with ${contact.email}.`} />}
      <Attached base={base} {...pdf} />
    </Letter>
  );
}
