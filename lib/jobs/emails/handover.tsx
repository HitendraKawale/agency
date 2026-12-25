// The end of a project by email (lib/jobs/handover.ts sends both), drawn as the Doop frame "E8 Handover": the letter, the
// handover doc, their referral link and the one favour; and the quote on its own, when it is asked later or they are reminded.
import { Fragment } from "react";
import { Link, Section, Text } from "react-email";
import { fileCount, type FileLink } from "@/lib/handover/handover";
import type { Link as Referral } from "@/lib/handover/load";
import { firstName, shortDate } from "@/lib/platform/format";
import { linkText, linkUrl, SHARE_PCT } from "@/lib/referrals/share";
import { MoneyEmail, small, text } from "./parts";

type Words = { words: string; name: string; role: string };

const heading = { margin: 0, fontSize: 16, lineHeight: "22px", fontWeight: 600 } as const;
const black = { color: "#000000", textDecoration: "underline" } as const;

/** Paragraphs as they were typed. */
function Typed({ body, first }: { body: string; first: number }) {
  return body.split(/\n{2,}/).map((p, i) => (
    <Text key={i} style={{ ...text, marginTop: i === 0 ? first : 12 }}>
      {p.split("\n").map((line, j) => (
        <Fragment key={j}>
          {j > 0 && <br />}
          {line}
        </Fragment>
      ))}
    </Text>
  ));
}

function Quoted({ quote: q }: { quote: Words }) {
  return (
    <>
      <Text style={text}>&quot;{q.words}&quot;</Text>
      <Text style={{ ...small, marginTop: 8 }}>
        {q.name}
        {q.role && `, ${q.role}`}
      </Text>
    </>
  );
}

export const handoverSubject = (contact: string) => `Thank you, ${firstName(contact)}`;

export function HandoverEmail({ contact, title, liveIso, letter, docUrl, files, link, quote, from, url }: { contact: string; title: string; /** null before it is live */ liveIso: string | null; letter: string; docUrl: string | null; files: FileLink[]; link: Referral | null; quote: Words | null; from: string; url: string }) {
  return (
    <MoneyEmail
      preview={`Your handover for ${title}${quote ? ", and one small favour" : ""}.`}
      title={handoverSubject(contact)}
      sub={liveIso ? `${title} went live on ${shortDate(liveIso)}.` : `Your handover for ${title}.`}
      action={{ label: "Open your handover", url, note: "It stays on your project page." }}
      foot={`Reply to this email and it comes straight to ${from}.`}
    >
      <Typed body={letter} first={24} />
      {docUrl && (
        <Section style={{ marginTop: 40 }}>
          <Text style={heading}>Handover doc</Text>
          <Text style={text}>
            <Link href={docUrl} style={black}>
              Open the handover doc
            </Link>
          </Text>
        </Section>
      )}
      {files.length > 0 && (
        <Section style={{ marginTop: 40 }}>
          <Text style={heading}>{files.length === 1 ? "Your file" : `Your ${fileCount(files.length)}`}</Text>
          {files.slice(0, 8).map((f, i) => (
            <Text key={f.id} style={{ ...text, marginTop: i === 0 ? 12 : 4 }}>
              <Link href={f.url} style={black}>
                {f.label}
              </Link>
            </Text>
          ))}
          {files.length > 8 && <Text style={{ ...small, marginTop: 8 }}>The rest are on your project page.</Text>}
        </Section>
      )}
      {link && (
        <Section style={{ marginTop: 40 }}>
          <Text style={heading}>If you know someone</Text>
          <Text style={text}>Send them your link. If they become a client, you get {SHARE_PCT}% of our profit on every invoice they pay, as credit or as a payout.</Text>
          <Text style={text}>
            <Link href={linkUrl(link.id)} style={black}>
              {linkText(link.id)}
            </Link>
          </Text>
        </Section>
      )}
      {quote && (
        <Section style={{ marginTop: 40 }}>
          <Text style={heading}>One favour</Text>
          <Text style={text}>We&apos;d like to quote you on our site, like this. Change the words if they aren&apos;t yours, or say no. We use them only if you approve them.</Text>
          <Quoted quote={quote} />
        </Section>
      )}
    </MoneyEmail>
  );
}

export const quoteSubject = "Can we quote you?";

export function QuoteEmail({ contact, title, quote, from, url }: { contact: string; title: string; quote: Words; from: string; url: string }) {
  return (
    <MoneyEmail
      preview={`"${quote.words}"`}
      title={quoteSubject}
      sub={`About ${title}.`}
      action={{ label: "Approve or change it", url: `${url}#quote`, note: "You can say no there too." }}
      foot={`Reply to this email and it comes straight to ${from}.`}
    >
      <Text style={{ ...text, marginTop: 24 }}>Hi {firstName(contact)}, we&apos;d like to put this on our site. We use it only if you approve the words.</Text>
      <Quoted quote={quote} />
    </MoneyEmail>
  );
}
