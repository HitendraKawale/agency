// The sign-in email (lib/auth/server.ts sends it). The same black on white as the digest, the BI monogram,
// one button. The plain-text part keeps the link, since it is the whole point.
import { Body, Button, Container, Head, Heading, Html, Img, Preview, Text } from "react-email";
import { LINK_MINUTES } from "../link";

const font = '-apple-system, BlinkMacSystemFont, "Helvetica Neue", Helvetica, Arial, sans-serif';
const grey = "#6b6b6b";

export const SUBJECT = "Sign in to Blank";

export default function SignIn({ url }: { url: string }) {
  return (
    <Html lang="en">
      <Head />
      <Preview>Your link to sign in to Blank</Preview>
      <Body style={{ margin: 0, backgroundColor: "#ffffff", color: "#000000", fontFamily: font }}>
        <Container style={{ maxWidth: 560, padding: "48px 24px" }}>
          <Img src="https://www.blankinterfaces.com/email/bi.png" width={41} height={32} alt="Blank Interfaces" />
          <Heading as="h1" style={{ margin: "40px 0 8px", fontSize: 24, lineHeight: "30px", fontWeight: 600, letterSpacing: "-0.02em" }}>
            {SUBJECT}
          </Heading>
          <Text style={{ margin: 0, fontSize: 15, lineHeight: "23px" }}>
            Here&apos;s your link to sign in to Blank. It works once, for the next {LINK_MINUTES} minutes.
          </Text>
          <Button
            href={url}
            style={{ marginTop: 24, backgroundColor: "#000000", color: "#ffffff", fontSize: 14, fontWeight: 500, padding: "10px 16px", borderRadius: 6 }}
          >
            Sign in
          </Button>
          <Text style={{ margin: "56px 0 0", fontSize: 12, lineHeight: "18px", color: grey }}>
            If you didn&apos;t ask for this, ignore it. Nobody can sign in without the link.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
