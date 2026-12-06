// The daily digest of project requests (mail.ts sends it). Black on white, the BI monogram at the top,
// one block per request with a button that starts the reply. `requests` are the newest few; `total`
// counts every request since the last digest. Preview with `pnpm email` (realtime/).
import { Body, Button, Container, Head, Heading, Html, Img, Link, Preview, Section, Text } from "react-email";
import type { Stored } from "../requests";

export type DigestProps = { requests: readonly Stored[]; total: number };

const font = '-apple-system, BlinkMacSystemFont, "Helvetica Neue", Helvetica, Arial, sans-serif';
const grey = "#6b6b6b";

const first = (name: string) => name.split(/\s+/)[0] ?? name;
const time = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) + " IST";
const replyTo = (r: Stored) =>
  `mailto:${r.email}?subject=${encodeURIComponent("Your project request")}&body=${encodeURIComponent(`Hi ${first(r.name)},\n\n`)}`;

export default function Digest({ requests, total }: DigestProps) {
  const n = total;
  const rest = total - requests.length;
  return (
    <Html lang="en">
      <Head />
      <Preview>{requests.map((r) => r.name).join(", ")}</Preview>
      <Body style={{ margin: 0, backgroundColor: "#ffffff", color: "#000000", fontFamily: font }}>
        <Container style={{ maxWidth: 560, padding: "48px 24px" }}>
          <Img src="https://www.blankinterfaces.com/email/bi.png" width={41} height={32} alt="Blank Interfaces" />
          <Heading as="h1" style={{ margin: "40px 0 8px", fontSize: 24, lineHeight: "30px", fontWeight: 600, letterSpacing: "-0.02em" }}>
            {n} project request{n === 1 ? "" : "s"}
          </Heading>
          <Text style={{ margin: 0, fontSize: 14, lineHeight: "20px", color: grey }}>
            {rest > 0
              ? `Since the last digest. The newest ${requests.length} are below; the other ${rest} are in pnpm requests.`
              : "Since the last digest, newest first."}
          </Text>

          {requests.map((r) => (
            <Section key={r.id} style={{ marginTop: 40 }}>
              <Text style={{ margin: 0, fontSize: 16, lineHeight: "22px", fontWeight: 600 }}>
                {r.name}
                {r.company ? <span style={{ fontWeight: 400, color: grey }}>, {r.company}</span> : null}
              </Text>
              <Text style={{ margin: "2px 0 0", fontSize: 14, lineHeight: "20px", color: grey }}>
                <Link href={`mailto:${r.email}`} style={{ color: grey, textDecoration: "underline" }}>
                  {r.email}
                </Link>
                {r.country ? ` · ${r.country}` : ""} · {time(r.at)}
              </Text>
              <Text style={{ margin: "12px 0 0", fontSize: 15, lineHeight: "23px", whiteSpace: "pre-wrap" }}>{r.details}</Text>
              <Button
                href={replyTo(r)}
                style={{ marginTop: 16, backgroundColor: "#000000", color: "#ffffff", fontSize: 14, fontWeight: 500, padding: "10px 16px", borderRadius: 6 }}
              >
                Reply to {first(r.name)}
              </Button>
            </Section>
          ))}

          <Text style={{ margin: "56px 0 0", fontSize: 12, lineHeight: "18px", color: grey }}>
            Every request, including older ones: pnpm requests
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

Digest.PreviewProps = {
  total: 2,
  requests: [
    {
      id: 3,
      at: "2026-11-29T12:56:00.000Z",
      mailed: null,
      name: "hitendra",
      email: "hitendraliladharkawale@gmail.com",
      company: "hitu",
      details: "saas app",
      lines: {},
      origin: "https://www.blankinterfaces.com",
      country: "GB",
    },
    {
      id: 2,
      at: "2026-11-29T05:57:00.000Z",
      mailed: null,
      name: "Arietty",
      email: "hello@arieety.com",
      company: "Yes",
      details: "A small application for a simple work we need to do to get somewhere.",
      lines: {},
      origin: "https://www.blankinterfaces.com",
      country: "IN",
    },
  ],
} satisfies DigestProps;
