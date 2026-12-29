// What the emails about proposals and money share: the type, the grey, a line with a name and a value, and the page
// around them (Doop frames E2, E6 and E7). Below them, the newer letter (Doop's Mail* family, the M frames on the
// Emails page): `Letter`, `Quote`, `Choice` and `Signature`. Only the returning-client email uses them so far.
import type { ReactNode } from "react";
import { Body, Button, Column, Container, Head, Heading, Html, Img, Link, Preview, Row, Section, Text } from "react-email";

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

/** Geist where the mail app loads web fonts (Apple Mail, iOS), the system face elsewhere. */
export const mailFont = `"Geist", ${font}`;
const tile = "#f3f3f3";

/**
 * Doop's MailLetter: 600 wide white paper, the black wordmark with what it is about on the right, one large statement that
 * is the point of the email, a short lead, then the body, the signature and a small foot. `base` is the site, for images.
 */
export function Letter({ base, preview, about, statement, lead, foot, signature, children }: { base: string; preview: string; about: string; statement: string; lead: string; foot?: string; signature: ReactNode; children: ReactNode }) {
  return (
    <Html lang="en">
      <Head>
        {/* eslint-disable-next-line @next/next/no-page-custom-font -- an email's head, not a Next page */}
        <link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&display=swap" rel="stylesheet" />
      </Head>
      <Preview>{preview}</Preview>
      <Body style={{ margin: 0, backgroundColor: "#ffffff", color: "#000000", fontFamily: mailFont, WebkitFontSmoothing: "antialiased" }}>
        <Container style={{ width: "100%", maxWidth: 600, padding: "44px 40px 48px" }}>
          <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ width: "100%", borderCollapse: "collapse" }}>
            <tbody>
              <tr>
                <td style={{ verticalAlign: "middle", padding: 0 }}>
                  <Img src={`${base}/email/wordmark.png`} width={72} height={17} alt="Blank" style={{ display: "block", border: 0 }} />
                </td>
                <td align="right" style={{ verticalAlign: "middle", padding: 0, textAlign: "right", fontSize: 13, lineHeight: "18px", color: grey }}>
                  {about}
                </td>
              </tr>
            </tbody>
          </table>
          <Heading as="h1" style={{ margin: "72px 0 0", fontSize: 44, lineHeight: "46px", fontWeight: 600, letterSpacing: "-0.045em" }}>
            {statement}
          </Heading>
          <Text style={{ margin: "20px 0 0", fontSize: 17, lineHeight: "25px", letterSpacing: "-0.01em" }}>{lead}</Text>
          {children}
          <Section style={{ marginTop: 56 }}>{signature}</Section>
          {foot && <Text style={{ margin: "40px 0 0", fontSize: 12, lineHeight: "18px", color: grey }}>{foot}</Text>}
        </Container>
      </Body>
    </Html>
  );
}

/** Doop's MailQuote: what they wrote, grey and smaller, with a line that says it is a quote and no rule beside it. */
export function Quote({ meta, body }: { meta: string; body: string }) {
  return (
    <Section style={{ marginTop: 36 }}>
      <Text style={{ margin: 0, fontSize: 13, lineHeight: "18px", color: grey }}>{meta}</Text>
      <Text style={{ margin: "6px 0 0", fontSize: 14, lineHeight: "21px", color: grey, whiteSpace: "pre-line" }}>{body}</Text>
    </Section>
  );
}

/**
 * Doop's MailChoice: one answer as one tap. The whole grey tile is the link: the project's icon (an 80px PNG with its corners
 * rounded already, shown at 40), its name, one fact, and what the tap does. The words are inside the link too, since desktop
 * Outlook only follows a link from its text. `gap` is the space above it.
 */
export function Choice({ href, icon, title, meta, action, gap }: { href: string; icon: string; title: string; meta: string; action: string; gap: number }) {
  return (
    <Link href={href} style={{ display: "block", marginTop: gap, textDecoration: "none", color: "#000000", backgroundColor: tile, borderRadius: 10 }}>
      <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{ width: "100%", borderCollapse: "collapse", backgroundColor: tile, borderRadius: 10 }}>
        <tbody>
          <tr>
            <td width={40} style={{ width: 40, padding: "18px 0 18px 20px", verticalAlign: "middle" }}>
              <Img src={icon} width={40} height={40} alt="" style={{ display: "block", border: 0, borderRadius: 9 }} />
            </td>
            <td style={{ padding: "18px 0 18px 16px", verticalAlign: "middle" }}>
              <p style={{ margin: 0, fontSize: 19, lineHeight: "24px", fontWeight: 600, letterSpacing: "-0.025em", color: "#000000" }}>{title}</p>
              <p style={{ margin: "3px 0 0", fontSize: 14, lineHeight: "20px", color: grey }}>{meta}</p>
            </td>
            <td align="right" style={{ padding: "18px 22px 18px 16px", verticalAlign: "middle", textAlign: "right", whiteSpace: "nowrap", fontSize: 14, lineHeight: "20px", fontWeight: 500, color: "#000000" }}>
              {action}
            </td>
          </tr>
        </tbody>
      </table>
    </Link>
  );
}

/** Doop's MailSignature: the sender's card (72 by 102), their name and role, and where a reply goes. */
export function Signature({ card, name, role, note }: { card: string; name: string; role: string; note: string }) {
  return (
    <table role="presentation" cellPadding={0} cellSpacing={0} style={{ borderCollapse: "collapse" }}>
      <tbody>
        <tr>
          <td style={{ verticalAlign: "bottom", padding: 0 }}>
            <Img src={card} width={72} height={102} alt="" style={{ display: "block", border: 0 }} />
          </td>
          <td style={{ verticalAlign: "bottom", padding: "0 0 2px 16px" }}>
            <p style={{ margin: 0, fontSize: 15, lineHeight: "20px", fontWeight: 600, letterSpacing: "-0.01em" }}>{name}</p>
            <p style={{ margin: 0, fontSize: 14, lineHeight: "20px", color: grey }}>{role}</p>
            <p style={{ margin: "12px 0 0", fontSize: 14, lineHeight: "20px", color: grey }}>{note}</p>
          </td>
        </tr>
      </tbody>
    </table>
  );
}
