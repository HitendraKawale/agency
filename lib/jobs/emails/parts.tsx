// What the emails about proposals and money share: the type, the grey, a line with a name and a value, and the page
// around them (Doop frames E2, E6 and E7).
import type { ReactNode } from "react";
import { Body, Button, Column, Container, Head, Heading, Html, Img, Preview, Row, Section, Text } from "react-email";

export const font = '-apple-system, BlinkMacSystemFont, "Helvetica Neue", Helvetica, Arial, sans-serif';
export const grey = "#6b6b6b";
export const small = { margin: 0, fontSize: 14, lineHeight: "20px", color: grey } as const;
export const text = { margin: "12px 0 0", fontSize: 15, lineHeight: "23px" } as const;

/** Doop's EmailLine: a name on the left, grey for a `fact`, and its value on the right. */
export function Fact({ label, value, tone = "fact" }: { label: string; value: string; tone?: "item" | "fact" | "total" }) {
  const cell = { padding: 0, fontSize: 15, lineHeight: "23px", verticalAlign: "top", fontWeight: tone === "total" ? 600 : 400 } as const;
  return (
    <Row>
      <Column style={{ ...cell, paddingRight: 24, color: tone === "fact" ? grey : "#000000" }}>{label}</Column>
      <Column align="right" style={cell}>
        {value}
      </Column>
    </Row>
  );
}

/** Facts under their own heading, or alone. */
export function Facts({ heading, children }: { heading?: string; children: ReactNode }) {
  return (
    <Section style={{ marginTop: heading ? 40 : 24 }}>
      {heading && <Text style={{ margin: "0 0 8px", fontSize: 16, lineHeight: "22px", fontWeight: 600 }}>{heading}</Text>}
      {children}
    </Section>
  );
}

/** Doop's EmailAttachment: what is attached, by name and size. */
export function Attached({ name, bytes }: { name: string; bytes: number }) {
  return (
    <table role="presentation" cellPadding={0} cellSpacing={0} style={{ marginTop: 24, backgroundColor: "#f3f3f3", borderRadius: 8 }}>
      <tbody>
        <tr>
          <td style={{ padding: "12px 0 12px 12px" }}>
            <Img src="https://www.blankinterfaces.com/email/file.png" width={16} height={16} alt="" />
          </td>
          <td style={{ padding: "10px 0 10px 10px", fontSize: 14, lineHeight: "20px", fontWeight: 500 }}>{name}</td>
          <td style={{ padding: "10px 14px 10px 10px", fontSize: 13, lineHeight: "20px", color: grey }}>{Math.max(1, Math.round(bytes / 1024))} KB</td>
        </tr>
      </tbody>
    </table>
  );
}

/** The page of an email about money: the wordmark, what happened in one line, the rest, and who answers. */
export function MoneyEmail({ preview, title, sub, action, foot, children }: { preview: string; title: string; sub: string; action: { label: string; url: string; note: string } | null; foot: string; children: ReactNode }) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={{ margin: 0, backgroundColor: "#ffffff", color: "#000000", fontFamily: font }}>
        <Container style={{ maxWidth: 560, padding: "48px 24px" }}>
          <Img src="https://www.blankinterfaces.com/email/bi.png" width={41} height={32} alt="Blank Interfaces" />
          <Heading as="h1" style={{ margin: "40px 0 8px", fontSize: 24, lineHeight: "30px", fontWeight: 600, letterSpacing: "-0.02em" }}>
            {title}
          </Heading>
          <Text style={small}>{sub}</Text>
          {children}
          {action && (
            <>
              <Button href={action.url} style={{ marginTop: 24, backgroundColor: "#000000", color: "#ffffff", fontSize: 14, fontWeight: 500, padding: "10px 16px", borderRadius: 6 }}>
                {action.label}
              </Button>
              <Text style={{ ...small, marginTop: 16 }}>{action.note}</Text>
            </>
          )}
          <Text style={{ margin: "56px 0 0", fontSize: 12, lineHeight: "18px", color: grey }}>{foot}</Text>
        </Container>
      </Body>
    </Html>
  );
}
