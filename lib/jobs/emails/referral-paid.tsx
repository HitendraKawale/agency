// "We paid you ₹24,000", 10 seconds or more after the crew recorded a payout with Email them on (lib/jobs/referral.ts sends it).
import { Section, Text } from "react-email";
import { firstName, formatRupees, shortDate } from "@/lib/platform/format";
import type { PayoutMethod } from "@/lib/referrals/share";
import { Fact, Facts, MoneyEmail, text } from "./parts";

export type ReferralPaidProps = {
  name: string;
  paise: number;
  method: PayoutMethod;
  reference: string;
  onIso: string;
  earnedPaise: number;
  /** what they'd had before this one */
  beforePaise: number;
  owedPaise: number;
  link: string | null;
  from: string;
};

export const referralPaidSubject = ({ paise, method }: Pick<ReferralPaidProps, "paise" | "method">) => (method === "credit" ? `${formatRupees(paise)} is off your invoice` : `We paid you ${formatRupees(paise)}`);

export default function ReferralPaidEmail({ name, paise, method, reference, onIso, earnedPaise, beforePaise, owedPaise, link, from }: ReferralPaidProps) {
  const how = method === "credit" ? `As credit note ${reference} on ${shortDate(onIso)}` : `${method === "upi" ? "By UPI" : "To your bank"} on ${shortDate(onIso)}${reference ? `, reference ${reference}` : ""}`;
  return (
    <MoneyEmail
      preview={`Your share for the clients you sent us. ${how}.`}
      title={referralPaidSubject({ paise, method })}
      sub={`${how}. Thank you, ${firstName(name)}.`}
      action={null}
      foot={link ? `Your link stays the same: ${link}` : `Something here looks wrong? Reply and ${from} will check it.`}
    >
      <Facts>
        <Fact label="Earned so far" value={formatRupees(earnedPaise)} tone="item" />
        {beforePaise > 0 && <Fact label="Paid before this" value={formatRupees(beforePaise)} tone="item" />}
        <Fact label="Paid now" value={formatRupees(paise)} tone="item" />
      </Facts>
      <Section style={{ marginTop: 16 }}>
        <Fact label="Still to come" value={formatRupees(owedPaise)} tone="total" />
      </Section>
      <Text style={{ ...text, marginTop: 24 }}>If it hasn&apos;t reached you, reply and {from} will look into it.</Text>
    </MoneyEmail>
  );
}
