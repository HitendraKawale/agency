// What a live project costs to run each month, line by line, on the 1st (lib/jobs/costs.ts sends it), drawn as the Doop frame
// "D10 Monthly costs".
import { monthlyTotal, type CostLine } from "@/lib/costs/costs";
import { firstName, formatRupees, shortDate } from "@/lib/platform/format";
import { Action, artOf, Card, Fact, Facts, Letter, type Signed } from "./parts";

export type CostsEmailProps = {
  base: string;
  /** null before the project has a name of its own */
  title: string | null;
  clientName: string;
  lines: CostLine[];
  launchedIso: string;
  contact: { name: string; email: string } | null;
  icon: string | null;
  sign: Signed;
  url: string;
};

/** "Vercel, hosting": a note that starts with an acronym keeps it. */
const named = ({ label, note }: CostLine) => (note ? `${label}, ${/^[A-Z][a-z]/.test(note) ? note.charAt(0).toLowerCase() + note.slice(1) : note}` : label);

export const costsSubject = ({ title, lines }: Pick<CostsEmailProps, "title" | "lines">) => `${title ?? "Your project"} costs ${formatRupees(monthlyTotal(lines))} a month to run`;

export default function CostsEmail({ base, title, clientName, lines, launchedIso, contact, icon, sign, url }: CostsEmailProps) {
  const total = formatRupees(monthlyTotal(lines));
  return (
    <Letter
      base={base}
      preview={`${lines.map((l) => l.label).join(", ")}, line by line.`}
      about={clientName}
      statement={`${total} a month\nto run it.`}
      lead={`${title ?? "Your project"}, live since ${shortDate(launchedIso)}. What each service costs, line by line.`}
      signature={sign}
    >
      <Card base={base} name={total} sub="A month, a list, not an invoice" fields={[["Services", String(lines.length)], ["Live since", shortDate(launchedIso)]]} icon={icon} art={artOf(base, 0, 1)} />
      <Facts>
        {lines.map((l) => (
          <Fact key={l.id} label={named(l)} value={formatRupees(l.monthlyPaise)} tone="item" />
        ))}
        <Fact label="Total" value={total} tone="total" />
      </Facts>
      {contact && <Action label="See monthly costs" url={url} note={`${firstName(contact.name)} can sign in with ${contact.email}.`} />}
    </Letter>
  );
}
