// "You earned ₹24,000", when someone in the crew presses Email their share (lib/jobs/referral.ts sends it), drawn as the Doop
// frame "E10 Referrer earned". They answer it to say how they'd like it.
import { Section, Text } from "react-email";
import { firstName, formatRupees, shortDate } from "@/lib/platform/format";
import type { Working } from "@/lib/referrals/share";
import { Fact, Facts, MoneyEmail, small, text } from "./parts";

export type ReferralShareProps = {
  name: string;
  /** the paid invoices it comes from, newest first */
  workings: Pick<Working, "number" | "clientName" | "paidIso" | "cameInPaise" | "costsPaise" | "sharePaise">[];
  owedPaise: number;
  earnedPaise: number;
  paidPaise: number;
  /** they are a client too, so it can go on their own invoice */
  credit: boolean;
  /** null once theirs has ended */
  link: string | null;
  from: string;
};

const clients = (w: ReferralShareProps["workings"]) => [...new Set(w.map((x) => x.clientName))].join(" and ");

export const referralShareSubject = ({ owedPaise, workings }: Pick<ReferralShareProps, "owedPaise" | "workings">) => {
  const names = [...new Set(workings.map((w) => w.clientName))];
  return `You earned ${formatRupees(owedPaise)}${names.length === 1 ? ` from ${names[0]}` : ""}`;
};

export default function ReferralShareEmail({ name, workings, owedPaise, earnedPaise, paidPaise, credit, link, from }: ReferralShareProps) {
  const [only] = workings;
  const sub = workings.length === 1 && only?.paidIso ? `${only.clientName}, who you sent our way, paid an invoice on ${shortDate(only.paidIso)}.` : `${clients(workings)}, who you sent our way, paid their invoices.`;
  return (
    <MoneyEmail
      preview={`Your 20% is ready. Tell us how you'd like it.`}
      title={`You earned ${formatRupees(owedPaise)}`}
      sub={sub}
      action={null}
      foot={link ? `Your link stays the same: ${link}` : `Something here looks wrong? Reply and ${from} will check it.`}
    >
      {workings.map((w) => (
        <Facts key={w.number} heading={workings.length > 1 ? w.clientName : undefined}>
          <Fact label={`Invoice ${w.number}`} value={formatRupees(w.cameInPaise)} tone="item" />
          {w.costsPaise > 0 && <Fact label="Outside costs on it" value={`−${formatRupees(w.costsPaise)}`} tone="item" />}
          {w.costsPaise > 0 && <Fact label="Profit" value={formatRupees(w.cameInPaise - w.costsPaise)} tone="item" />}
          <Section style={{ marginTop: 16 }}>
            <Fact label="Your 20%" value={formatRupees(w.sharePaise)} tone="total" />
          </Section>
        </Facts>
      ))}
      {paidPaise > 0 && <Text style={{ ...small, marginTop: 8 }}>So far you&apos;ve earned {formatRupees(earnedPaise)}, of which {formatRupees(paidPaise)} is already paid.</Text>}
      <Text style={{ ...text, marginTop: 40 }}>
        Hi {firstName(name)}, thank you again for the introduction. Reply with your UPI ID or bank details and we&apos;ll pay it{credit ? ", or we can take it off your own next invoice" : ""}.
      </Text>
    </MoneyEmail>
  );
}
