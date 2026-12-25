// A crew member's reply to a client (lib/jobs/reply.ts sends it). It reads as a letter from a person: what they
// wrote, their name, then what the client wrote, so the answer has its context in any mail app.
import { Fragment } from "react";
import { Body, Container, Head, Html, Link, Preview, Section, Text } from "react-email";

export type ReplyProps = {
  body: string;
  from: string;
  /** what they wrote to us, quoted under the answer */
  wrote: { details: string; at: Date } | null;
  /** their proposal in /c, when that is what they asked about */
  proposalUrl: string | null;
  /** their messages in /c, when it is about the work instead */
  messagesUrl?: string;
};

const font = '-apple-system, BlinkMacSystemFont, "Helvetica Neue", Helvetica, Arial, sans-serif';
const grey = "#6b6b6b";
const text = { margin: 0, fontSize: 15, lineHeight: "23px" } as const;

const day = (at: Date) => at.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" });

/** Line breaks as <br>: Outlook ignores white-space, and the plain-text version is made from this HTML. */
const Lines = ({ children }: { children: string }) =>
  children.split("\n").map((line, i) => (
    <Fragment key={i}>
      {i > 0 && <br />}
      {line}
    </Fragment>
  ));

export const SUBJECT = "Your project request";

export default function Reply({ body, from, wrote, proposalUrl, messagesUrl }: ReplyProps) {
  const open = messagesUrl ? { label: "Open your messages", url: messagesUrl } : proposalUrl ? { label: "Open your proposal", url: proposalUrl } : null;
  return (
    <Html lang="en">
      <Head />
      <Preview>{body.slice(0, 140)}</Preview>
      <Body style={{ margin: 0, backgroundColor: "#ffffff", color: "#000000", fontFamily: font }}>
        <Container style={{ maxWidth: 560, margin: 0, padding: "24px" }}>
          <Text style={text}>
            <Lines>{body}</Lines>
          </Text>
          <Text style={{ ...text, marginTop: 24 }}>
            <Lines>{`${from}\nBlank Interfaces`}</Lines>
          </Text>
          {open && (
            <Text style={{ ...text, marginTop: 24 }}>
              <Link href={open.url} style={{ color: "#000000", textDecoration: "underline" }}>
                {open.label}
              </Link>
            </Text>
          )}
          {wrote && (
            <Section style={{ marginTop: 40 }}>
              <Text style={{ margin: 0, fontSize: 13, lineHeight: "20px", color: grey }}>You wrote on {day(wrote.at)}:</Text>
              <Text style={{ ...text, marginTop: 8, fontSize: 14, lineHeight: "21px", color: grey }}>
                <Lines>{wrote.details}</Lines>
              </Text>
            </Section>
          )}
        </Container>
      </Body>
    </Html>
  );
}
