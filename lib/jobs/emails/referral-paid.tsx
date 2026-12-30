// "We paid you ₹24,000", 10 seconds or more after the crew recorded a payout with Email them on (lib/jobs/referral.ts sends
// it), drawn as the Doop frame "D25 Referral paid".
import { firstName, formatRupees, shortDate } from "@/lib/platform/format";
import type { PayoutMethod } from "@/lib/referrals/share";
import { artOf, Card, Fact, Facts, Letter, Say, type Signed } from "./parts";

export type ReferralPaidProps = {
  base: string;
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
  sign: Signed;
};

export const referralPaidSubject = ({ paise, method }: Pick<ReferralPaidProps, "paise" | "method">) => (method === "credit" ? `${formatRupees(paise)} is off your invoice` : `We paid you ${formatRupees(paise)}`);

export default function ReferralPaidEmail({ base, name, paise, method, reference, onIso, earnedPaise, beforePaise, owedPaise, link, sign }: ReferralPaidProps) {
  const how = method === "credit" ? `As credit note ${reference} on ${shortDate(onIso)}` : `${method === "upi" ? "By UPI" : "To your bank"} on ${shortDate(onIso)}${reference ? `, reference ${reference}` : ""}`;
  const whole = Math.max(1, earnedPaise);
  return (
    <Letter base={base} preview={`Your share for the clients you sent us. ${how}.`} about="Referrals" statement={`${referralPaidSubject({ paise, method })}.`} lead={`${how}. Thank you, ${firstName(name)}.`} signature={sign} foot={link ? `Your link stays the same: ${link}` : undefined}>
      <Card base={base} name={formatRupees(paise)} sub={method === "credit" ? "Off your own invoice" : method === "upi" ? "Paid to you by UPI" : "Paid to your bank"} fields={[["On", shortDate(onIso)], ["Earned so far", formatRupees(earnedPaise)], ["Still to come", formatRupees(owedPaise)]]} icon={null} art={artOf(base, beforePaise / whole, paise / whole)} />
      <Facts>
        <Fact label="Earned so far" value={formatRupees(earnedPaise)} tone="item" />
        {beforePaise > 0 && <Fact label="Paid before this" value={formatRupees(beforePaise)} tone="item" />}
        <Fact label="Paid now" value={formatRupees(paise)} tone="item" />
        <Fact label="Still to come" value={formatRupees(owedPaise)} tone="total" />
      </Facts>
      <Say gap={24}>If it hasn&apos;t reached you, reply and {sign.name === "Blank" ? "we'll" : "I'll"} look into it.</Say>
    </Letter>
  );
}
