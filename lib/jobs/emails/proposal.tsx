// "Your proposal is ready" (lib/jobs/proposal.ts sends it), drawn as the Doop frame "E2 Proposal sent": the note from
// whoever sent it, the dates, the price and one button. Black on white like the other emails.
import { Fragment } from "react";
import { Body, Button, Column, Container, Head, Heading, Html, Img, Preview, Row, Section, Text } from "react-email";
import { firstName, formatRupees, shortDate } from "@/lib/platform/format";
import { paymentLabel, rangeLabel, span, total, type Content } from "@/lib/proposals/content";

export type ProposalEmailProps = {
  number: string;
  version: number;
  clientName: string;
  /** the contact's full name */
  contact: string;
  note: string;
  content: Content;
  /** the crew member who sent it */
  from: string;
  url: string;
};

const font = '-apple-system, BlinkMacSystemFont, "Helvetica Neue", Helvetica, Arial, sans-serif';
const grey = "#6b6b6b";
const small = { margin: 0, fontSize: 14, lineHeight: "20px", color: grey } as const;

export const subjectOf = ({ number, version, clientName }: Pick<ProposalEmailProps, "number" | "version" | "clientName">) =>
  version === 1 ? `Proposal ${number} for ${clientName}` : `Proposal ${number} for ${clientName}, version ${version}`;

const withYear = (iso: string) => `${shortDate(iso)} ${iso.slice(0, 4)}`;

/** One fact, its name on the left and its value on the right. */
function Fact({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  const cell = { padding: "5px 0", fontSize: 15, lineHeight: "22px", verticalAlign: "top" } as const;
  return (
    <Row>
      <Column style={{ ...cell, color: strong ? "#000000" : grey, fontWeight: strong ? 600 : 400 }}>{label}</Column>
      <Column align="right" style={{ ...cell, fontWeight: strong ? 600 : 400 }}>
        {value}
      </Column>
    </Row>
  );
}

export default function ProposalEmail(p: ProposalEmailProps) {
  const { content: c } = p;
  const { startIso, endIso } = span(c);
  const price = formatRupees(total(c));
  const opening = `Hi ${firstName(p.contact)},`;
  return (
    <Html lang="en">
      <Head />
      <Preview>{`${price}, ${rangeLabel(startIso, endIso)}. Valid until ${c.validUntilIso ? shortDate(c.validUntilIso) : ""}.`}</Preview>
      <Body style={{ margin: 0, backgroundColor: "#ffffff", color: "#000000", fontFamily: font }}>
        <Container style={{ maxWidth: 560, padding: "48px 24px" }}>
          <Img src="https://www.blankinterfaces.com/email/bi.png" width={41} height={32} alt="Blank Interfaces" />
          <Heading as="h1" style={{ margin: "40px 0 8px", fontSize: 24, lineHeight: "30px", fontWeight: 600, letterSpacing: "-0.02em" }}>
            {p.version === 1 ? `Proposal ${p.number} is ready` : `Version ${p.version} of ${p.number} is ready`}
          </Heading>
          <Text style={small}>
            {c.title}, for {p.clientName}.
          </Text>
          <Text style={{ margin: "24px 0 0", fontSize: 15, lineHeight: "23px" }}>
            {opening}
            {p.note.split("\n").map((line, i) => (
              <Fragment key={i}>
                <br />
                {line}
              </Fragment>
            ))}
          </Text>
          <Section style={{ marginTop: 24 }}>
            {c.phases.map((phase) => (
              <Fact key={phase.id} label={phase.name} value={rangeLabel(phase.startIso, phase.endIso)} />
            ))}
          </Section>
          <Section style={{ marginTop: 16 }}>
            <Fact label="Price" value={price} strong />
            {c.monthly && <Fact label="Or by the month" value={`${formatRupees(c.monthly.pricePaise)} for ${c.monthly.days} days a month`} />}
            {c.validUntilIso && <Fact label="Valid until" value={withYear(c.validUntilIso)} />}
          </Section>
          <Text style={{ ...small, marginTop: 8 }}>{c.payments.map(paymentLabel).join(", ")}.</Text>
          <Button
            href={p.url}
            style={{ marginTop: 24, backgroundColor: "#000000", color: "#ffffff", fontSize: 14, fontWeight: 500, padding: "10px 16px", borderRadius: 6 }}
          >
            Open the proposal
          </Button>
          <Text style={{ ...small, marginTop: 16 }}>
            Sign in with this email address to read it, ask something or accept it.
            {p.version > 1 && " It opens on what changed since the last version."}
          </Text>
          <Text style={{ margin: "56px 0 0", fontSize: 12, lineHeight: "18px", color: grey }}>Reply to this email and it comes straight to {p.from}.</Text>
        </Container>
      </Body>
    </Html>
  );
}
