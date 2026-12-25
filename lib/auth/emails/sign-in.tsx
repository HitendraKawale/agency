// The sign-in email (lib/auth/server.ts sends it). The same black on white as the digest, the BI monogram,
// and the code to type, or for a crew invite one button. The plain-text part keeps either, since it is the whole point.
import { Body, Button, Container, Head, Heading, Html, Img, Preview, Text } from "react-email";
import { CODE_MINUTES, LINK_MINUTES } from "../link";

const font = '-apple-system, BlinkMacSystemFont, "Helvetica Neue", Helvetica, Arial, sans-serif';
const grey = "#6b6b6b";

export const SUBJECT = "Sign in to Blank";

/** The same email for someone finishing a crew invite. */
export const JOIN_SUBJECT = "Finish joining Blank";

/** The code is in the subject, so a notification is enough to read it from. */
export const codeSubject = (code: string) => `${code} is your BLANK code`;

export type SignInEmail = { code: string; url?: undefined; joining?: undefined } | { url: string; joining?: boolean; code?: undefined };

export default function SignIn({ url, code, joining = false }: SignInEmail) {
  const subject = joining ? JOIN_SUBJECT : SUBJECT;
  return (
    <Html lang="en">
      <Head />
      <Preview>{code ? "Type it where you were signing in" : joining ? "One click and your pass is real" : "Your link to sign in to Blank"}</Preview>
      <Body style={{ margin: 0, backgroundColor: "#ffffff", color: "#000000", fontFamily: font }}>
        <Container style={{ maxWidth: 560, padding: "48px 24px" }}>
          <Img src="https://www.blankinterfaces.com/email/bi.png" width={41} height={32} alt="Blank Interfaces" />
          <Heading as="h1" style={{ margin: "40px 0 8px", fontSize: 24, lineHeight: "30px", fontWeight: 600, letterSpacing: "-0.02em" }}>
            {subject}
          </Heading>
          <Text style={{ margin: 0, fontSize: 15, lineHeight: "23px" }}>
            {code ? "Type this where you were signing in." : joining ? "Open this and your pass is real." : "Here's your link to sign in to Blank."} It works once, for the next {code ? CODE_MINUTES : LINK_MINUTES} minutes.
          </Text>
          {code && <Text style={{ margin: "24px 0 0", fontSize: 48, lineHeight: "56px", fontWeight: 600, letterSpacing: "0.02em" }}>{code}</Text>}
          {url && <Button
            href={url}
            style={{ marginTop: 24, backgroundColor: "#000000", color: "#ffffff", fontSize: 14, fontWeight: 500, padding: "10px 16px", borderRadius: 6 }}
          >
            {joining ? "Join the crew" : "Sign in"}
          </Button>}
          <Text style={{ margin: "56px 0 0", fontSize: 12, lineHeight: "18px", color: grey }}>
            If you didn&apos;t ask for this, ignore it. {code ? "Nobody can sign in without the code, so don't pass it on." : "Nobody can sign in without the link."}
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
