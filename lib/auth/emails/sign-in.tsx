// The sign-in email (lib/auth/server.ts sends it), drawn as the Doop frames "D19 Sign-in code" and "D21 Crew sign-in code": a
// client's code is printed on their project's card; a crew member's sits beside their own crew card, and has no signature,
// since the card is them. A link (a crew invite being finished) is one button. The plain-text part keeps the code or the link,
// since it is the whole point.
import { Img } from "react-email";
import { Action, artOf, Card, font, Letter, Say } from "@/lib/jobs/emails/parts";
import { blankSign } from "@/lib/jobs/sign";
import { CODE_MINUTES, LINK_MINUTES } from "../link";

export const SUBJECT = "Sign in to Blank";

/** The same email for someone finishing a crew invite. */
export const JOIN_SUBJECT = "Finish joining Blank";

/** The code is in the subject, so a notification is enough to read it from. */
export const codeSubject = (code: string) => `${code} is your BLANK code`;

/** Who is signing in, as far as the email needs to know: a crew member's card, or the project a client will land on. */
export type SignInReader = { kind: "crew"; name: string; card: string } | { kind: "client"; email: string; project: string; client: string; icon: string | null } | null;

export type SignInEmail = ({ code: string; url?: undefined; joining?: undefined } | { url: string; joining?: boolean; code?: undefined }) & { base?: string; reader?: SignInReader };

const first = (name: string) => name.split(/\s+/)[0] ?? name;
const IGNORE_CODE = "If you didn't ask for this, ignore it. Nobody can sign in without the code, so don't pass it on.";
const IGNORE_LINK = "If you didn't ask for this, ignore it. Nobody can sign in without the link.";

export default function SignIn({ url, code, joining = false, base = "https://www.blankinterfaces.com", reader = null }: SignInEmail) {
  const once = `It works once, for the next ${code ? CODE_MINUTES : LINK_MINUTES} minutes.`;
  if (url) {
    return (
      <Letter base={base} preview={joining ? "One click and your card is real" : "Your link to sign in to Blank"} about={joining ? "Crew" : "Sign in"} statement={`${joining ? JOIN_SUBJECT : SUBJECT}.`} lead={`${joining ? "Open this and you're on the crew." : "Here's your link to sign in to Blank."} ${once}`} signature={blankSign(base, IGNORE_LINK)}>
        {reader?.kind === "crew" && <Img src={reader.card} width={200} height={283} alt={`${reader.name}'s crew card`} style={{ display: "block", marginTop: 40, border: 0, borderRadius: 12 }} />}
        <Action label={joining ? "Join the crew" : "Sign in"} url={url} />
      </Letter>
    );
  }
  if (reader?.kind === "crew") {
    return (
      <Letter base={base} preview="Type it where you were signing in" about="Crew" statement={`Your code, ${first(reader.name)}.`} lead={`Type it where you were signing in. ${once}`} signature={null} foot={IGNORE_CODE}>
        <table role="presentation" cellPadding={0} cellSpacing={0} style={{ marginTop: 36, borderCollapse: "collapse" }}>
          <tbody>
            <tr>
              <td style={{ verticalAlign: "bottom", padding: 0 }}>
                <Img src={reader.card} width={168} height={238} alt={`${reader.name}'s crew card`} style={{ display: "block", border: 0, borderRadius: 10 }} />
              </td>
              <td style={{ verticalAlign: "bottom", padding: "0 0 4px 28px" }}>
                <p style={{ margin: 0, fontFamily: font, fontSize: 52, lineHeight: "54px", fontWeight: 600, letterSpacing: "-0.02em", whiteSpace: "nowrap" }}>{code}</p>
              </td>
            </tr>
          </tbody>
        </table>
      </Letter>
    );
  }
  return (
    <Letter base={base} preview="Type it where you were signing in" about={reader?.client ?? "Sign in"} statement="Your code to sign in." lead={`Type it where you were signing in. ${once}`} signature={blankSign(base, "Sent because someone asked to sign in with this address.")} foot={IGNORE_CODE}>
      {reader?.kind === "client" ? (
        <Card base={base} name={code ?? ""} sub={reader.project} fields={[["Signing in as", reader.email], ["Works for", `${CODE_MINUTES} minutes`]]} icon={reader.icon} art={artOf(base, 0, 1)} />
      ) : (
        <Say gap={24}>
          <span style={{ fontFamily: font, fontSize: 48, lineHeight: "56px", fontWeight: 600, letterSpacing: "0.04em" }}>{code}</span>
        </Say>
      )}
    </Letter>
  );
}
