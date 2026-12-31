// "You earned ₹24,000", when someone in the crew presses Email their share (lib/jobs/referral.ts sends it), drawn as the Doop
// frame "D24 Referral share". They answer it to say how they'd like it. The card lights their share of what came in.
import { firstName, formatRupees, shortDate } from "@/lib/platform/format";
import type { Working } from "@/lib/referrals/share";
import { artOf, Card, Fact, Facts, Letter, Say, Small, type Signed } from "./parts";

export type ReferralShareProps = {
  base: string;
  name: string;
  /** the paid invoices it comes from, newest first */
  workings: Pick<Working, "number" | "clientName" | "paidIso" | "cameInPaise" | "costsPaise" | "sharePaise" | "pct">[];
  owedPaise: number;
  earnedPaise: number;
  paidPaise: number;
  /** they are a client too, so it can go on their own invoice */
  credit: boolean;
  /** null once theirs has ended */
  link: string | null;
  sign: Signed;
};

const clients = (w: ReferralShareProps["workings"]) => [...new Set(w.map((x) => x.clientName))].join(" and ");

export const referralShareSubject = ({ owedPaise, workings }: Pick<ReferralShareProps, "owedPaise" | "workings">) => {
  const names = [...new Set(workings.map((w) => w.clientName))];
  return `You earned ${formatRupees(owedPaise)}${names.length === 1 ? ` from ${names[0]}` : ""}`;
};

export default function ReferralShareEmail({ base, name, workings, owedPaise, earnedPaise, paidPaise, credit, link, sign }: ReferralShareProps) {
  const [only] = workings;
  const lead = workings.length === 1 && only?.paidIso ? `${only.clientName}, who you sent our way, paid an invoice on ${shortDate(only.paidIso)}.` : `${clients(workings)}, who you sent our way, paid their invoices.`;
  const cameIn = workings.reduce((sum, w) => sum + w.cameInPaise, 0);
  const fields = [...(only && workings.length === 1 ? [["From invoice", only.number] as const] : [["Invoices", String(workings.length)] as const]), ...(only?.paidIso ? [["Paid on", shortDate(only.paidIso)] as const] : []), ["Earned so far", formatRupees(earnedPaise)] as const];
  return (
    <Letter base={base} preview="Your share is ready. Tell us how you'd like it." about="Referrals" statement={`You earned ${formatRupees(owedPaise)}.`} lead={lead} signature={sign} foot={link ? `Your link stays the same: ${link}` : undefined}>
      <Card base={base} name={formatRupees(owedPaise)} sub={`Your share from ${clients(workings)}`} fields={fields} icon={null} art={artOf(base, cameIn > 0 ? 1 - owedPaise / cameIn : 0, cameIn > 0 ? owedPaise / cameIn : 1)} />
      {workings.map((w) => (
        <Facts key={w.number} heading={workings.length > 1 ? w.clientName : undefined}>
          <Fact label={`Invoice ${w.number}`} value={formatRupees(w.cameInPaise)} tone="item" />
          {w.costsPaise > 0 && <Fact label="Outside costs on it" value={`−${formatRupees(w.costsPaise)}`} tone="item" />}
          {w.costsPaise > 0 && <Fact label="Profit" value={formatRupees(w.cameInPaise - w.costsPaise)} tone="item" />}
          <Fact label={`Your ${w.pct}%`} value={formatRupees(w.sharePaise)} tone="total" />
        </Facts>
      ))}
      {paidPaise > 0 && <Small>So far you&apos;ve earned {formatRupees(earnedPaise)}, of which {formatRupees(paidPaise)} is already paid.</Small>}
      <Say gap={36}>
        Thank you again for the introduction, {firstName(name)}. Reply with your UPI ID or bank details and we&apos;ll pay it{credit ? ", or we can take it off your own next invoice" : ""}.
      </Say>
    </Letter>
  );
}
