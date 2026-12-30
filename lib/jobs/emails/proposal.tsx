// "Proposal LC-02 is ready" (lib/jobs/proposal.ts sends it), drawn as the Doop frame "D1 Proposal ready": the note from
// whoever sent it, the card with the price and its dates on the proposal cover's gradient, the phases, and one button.
import { firstName, formatRupees, shortDate } from "@/lib/platform/format";
import { gstShort } from "@/lib/platform/tax";
import { paymentLabel, rangeLabel, span, total, type Content } from "@/lib/proposals/content";
import { Action, artOf, Card, Fact, Facts, Letter, Small, Typed, type Signed } from "./parts";

export type ProposalEmailProps = {
  base: string;
  number: string;
  version: number;
  clientName: string;
  /** the contact's full name */
  contact: string;
  note: string;
  content: Content;
  /** the project's icon for email, or null */
  icon: string | null;
  sign: Signed;
  url: string;
};

export const subjectOf = ({ number, version, clientName }: Pick<ProposalEmailProps, "number" | "version" | "clientName">) =>
  version === 1 ? `Proposal ${number} for ${clientName}` : `Proposal ${number} for ${clientName}, version ${version}`;

/** The note's first paragraph after the greeting, as the lead, and the rest. */
export function opening(name: string, note: string): { lead: string; rest: string } {
  const [first = "", ...rest] = note.trim().split(/\n{2,}/);
  return { lead: `Hi ${firstName(name)},\n${first}`.trim(), rest: rest.join("\n\n") };
}

export default function ProposalEmail(p: ProposalEmailProps) {
  const { content: c } = p;
  const { startIso, endIso } = span(c);
  const price = formatRupees(total(c));
  const { lead, rest } = opening(p.contact, p.note);
  const fields = [
    ...(c.validUntilIso ? [["Valid until", shortDate(c.validUntilIso)] as const] : []),
    ...(startIso ? [["Starts", shortDate(startIso)] as const] : []),
    ...(endIso ? [["Live by", shortDate(endIso)] as const] : []),
  ];
  return (
    <Letter
      base={p.base}
      preview={`${price}, ${rangeLabel(startIso, endIso)}.${c.validUntilIso ? ` Valid until ${shortDate(c.validUntilIso)}.` : ""}`}
      about={p.clientName}
      statement={p.version === 1 ? `Proposal ${p.number} is ready.` : `Version ${p.version} of ${p.number} is ready.`}
      lead={lead}
      signature={p.sign}
    >
      {rest && <Typed body={rest} />}
      <Card base={p.base} name={price} sub={c.title} fields={fields} icon={p.icon} art={artOf(p.base, 0, 1)} />
      <Facts>
        {c.phases.map((phase) => (
          <Fact key={phase.id} label={phase.name} value={rangeLabel(phase.startIso, phase.endIso)} tone="item" />
        ))}
        {c.monthly && <Fact label="Or by the month" value={`${formatRupees(c.monthly.pricePaise)} for ${c.monthly.days} days a month`} />}
      </Facts>
      <Small>
        {c.payments.map(paymentLabel).join(", ")}. {gstShort}
      </Small>
      <Action
        label="Open the proposal"
        url={p.url}
        note={`Sign in with this address to read it, ask something or accept it.${p.version > 1 ? " It opens on what changed since the last version." : ""}`}
      />
    </Letter>
  );
}
