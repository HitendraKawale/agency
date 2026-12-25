// What a live project costs to run each month, line by line, on the 1st (lib/jobs/costs.ts sends it), drawn as the Doop frame
// "E9 Monthly costs".
import { Section, Text } from "react-email";
import { monthlyTotal, type CostLine } from "@/lib/costs/costs";
import { firstName, formatRupees, shortDate } from "@/lib/platform/format";
import { Fact, Facts, MoneyEmail, small } from "./parts";

export type CostsEmailProps = {
  /** null before the project has a name of its own */
  title: string | null;
  lines: CostLine[];
  launchedIso: string;
  contact: { name: string; email: string } | null;
  url: string;
};

/** "Vercel, hosting": a note that starts with an acronym keeps it. */
const named = ({ label, note }: CostLine) => (note ? `${label}, ${/^[A-Z][a-z]/.test(note) ? note.charAt(0).toLowerCase() + note.slice(1) : note}` : label);

export const costsSubject = ({ title, lines }: Pick<CostsEmailProps, "title" | "lines">) => `${title ?? "Your project"} costs ${formatRupees(monthlyTotal(lines))} a month to run`;

export default function CostsEmail({ title, lines, launchedIso, contact, url }: CostsEmailProps) {
  const total = formatRupees(monthlyTotal(lines));
  return (
    <MoneyEmail
      preview={`${lines.map((l) => l.label).join(", ")}, line by line.`}
      title={`${total} a month to run it`}
      sub={`${title ?? "Your project"}. Live since ${shortDate(launchedIso)}.`}
      action={contact && { label: "See monthly costs", url, note: `${firstName(contact.name)} can sign in with ${contact.email}.` }}
      foot="Want to move a service to your own account, or cut one? Reply and we'll walk you through it."
    >
      <Facts>
        {lines.map((l) => (
          <Fact key={l.id} label={named(l)} value={formatRupees(l.monthlyPaise)} tone="item" />
        ))}
      </Facts>
      <Section style={{ marginTop: 16 }}>
        <Fact label="Total" value={total} tone="total" />
      </Section>
      <Text style={{ ...small, marginTop: 8 }}>This is a list, not an invoice.</Text>
    </MoneyEmail>
  );
}
