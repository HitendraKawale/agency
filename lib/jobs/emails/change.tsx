// "Here is what your change costs" (lib/jobs/change.ts sends it), drawn as the Doop frame "C7 Change" in the style of the
// other emails: what they get, the price, and what it does to the end date.
import { Fragment } from "react";
import { Section, Text } from "react-email";
import { endMove, inDays, type Change } from "@/lib/changes/change";
import { firstName, formatRupees, shortDate } from "@/lib/platform/format";
import { gstLine } from "@/lib/platform/tax";
import { Fact, Facts, MoneyEmail, small, text } from "./parts";

export type ChangeEmailProps = {
  change: Pick<Change, "title" | "body" | "basis" | "days"> & { pricePaise: number };
  /** the project's own title */
  project: string;
  contact: string;
  /** what the project comes to with it; null by the month */
  total: { fromPaise: number; toPaise: number } | null;
  move: ReturnType<typeof endMove>;
  from: string;
  url: string;
};

export const changeSubject = (c: { title: string; pricePaise: number }) => `${c.title}, ${formatRupees(c.pricePaise)}`;

export function ChangeEmail({ change: c, project, contact, total, move, from, url }: ChangeEmailProps) {
  const price = formatRupees(c.pricePaise);
  return (
    <MoneyEmail
      preview={`${price}${move ? `, and ${move.phase} ends on ${shortDate(move.toIso)}` : ""}. We start once you accept.`}
      title={c.title}
      sub={`A change to ${project}. We start on it once you accept.`}
      action={{ label: "Accept or say not now", url, note: "Until you answer, the rest carries on as agreed." }}
      foot={`Reply to this email and it comes straight to ${from}.`}
    >
      <Text style={{ ...text, marginTop: 24 }}>
        Hi {firstName(contact)},
        {c.body.split("\n").map((line, i) => (
          <Fragment key={i}>
            <br />
            {line}
          </Fragment>
        ))}
      </Text>
      <Facts>
        <Fact label="Price" value={price} tone="total" />
        {total && <Fact label="The project comes to" value={`${formatRupees(total.toPaise)}, was ${formatRupees(total.fromPaise)}`} />}
        {move ? <Fact label={`${move.phase} ends`} value={`${shortDate(move.toIso)}, ${inDays(c.days)} later`} /> : <Fact label="Dates" value="Nothing moves" />}
      </Facts>
      <Section>
        <Text style={{ ...small, marginTop: 12 }}>
          {gstLine} This isn&apos;t in what you signed. {c.basis}. Fixes to anything in your proposal are never charged.
        </Text>
      </Section>
    </MoneyEmail>
  );
}
