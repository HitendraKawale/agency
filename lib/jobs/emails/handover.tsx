// The end of a project by email (lib/jobs/handover.ts sends both), drawn as the Doop frames "D11 Handover" and "D12 Quote
// asked": the letter, the handover doc, their files, their referral link and the one favour; and the quote on its own, when it
// is asked later or they are reminded.
import { Link } from "react-email";
import { fileCount, type FileLink } from "@/lib/handover/handover";
import type { Link as Referral } from "@/lib/handover/load";
import { firstName, shortDate } from "@/lib/platform/format";
import { linkText, linkUrl, SHARE_PCT } from "@/lib/referrals/share";
import { Action, artOf, Card, Letter, Say, Small, Typed, type Signed } from "./parts";

type Words = { words: string; name: string; role: string };

const heading = { margin: 0, fontSize: 17, lineHeight: "24px", fontWeight: 600, letterSpacing: "-0.015em" } as const;
const ink = { color: "inherit", textDecoration: "underline", textUnderlineOffset: 3 } as const;

function Quoted({ quote: q }: { quote: Words }) {
  return (
    <>
      <p style={{ margin: "12px 0 0", fontSize: 22, lineHeight: "29px", fontWeight: 500, letterSpacing: "-0.02em" }}>&quot;{q.words}&quot;</p>
      <Small>
        {q.name}
        {q.role && `, ${q.role}`}
      </Small>
    </>
  );
}

export const handoverSubject = (contact: string) => `Thank you, ${firstName(contact)}`;

export function HandoverEmail(p: { base: string; contact: string; title: string; /** null before it is live */ liveIso: string | null; letter: string; docUrl: string | null; files: FileLink[]; link: Referral | null; quote: Words | null; icon: string | null; sign: Signed; url: string }) {
  const { base, title, liveIso, letter, docUrl, files, link, quote } = p;
  const fields = [...(liveIso ? [["Live since", shortDate(liveIso)] as const] : []), ["Files", String(files.length)] as const, ...(link ? [["Your link", `/r/${link.id}`] as const] : [])];
  return (
    <Letter
      base={base}
      preview={`Your handover for ${title}${quote ? ", and one small favour" : ""}.`}
      about={title}
      statement={`${handoverSubject(p.contact)}.`}
      lead={`${liveIso ? `${title} went live on ${shortDate(liveIso)}.` : `Your handover for ${title}.`} Everything we made for you is below, and it stays on your project page.`}
      signature={p.sign}
    >
      <Card base={base} name="Handed over" sub={title} fields={fields} icon={p.icon} art={artOf(base, 0, 1)} />
      <Typed body={letter} first={36} />
      {docUrl && (
        <div style={{ marginTop: 40 }}>
          <p style={heading}>Handover doc</p>
          <Say gap={8}>
            <Link href={docUrl} className="m-ink" style={ink}>
              Open the handover doc
            </Link>
          </Say>
        </div>
      )}
      {files.length > 0 && (
        <div style={{ marginTop: 40 }}>
          <p style={heading}>{files.length === 1 ? "Your file" : `Your ${fileCount(files.length)}`}</p>
          {files.slice(0, 8).map((f, i) => (
            <Say key={f.id} gap={i === 0 ? 8 : 4}>
              <Link href={f.url} className="m-ink" style={ink}>
                {f.label}
              </Link>
            </Say>
          ))}
          {files.length > 8 && <Small>The rest are on your project page.</Small>}
        </div>
      )}
      {link && (
        <div style={{ marginTop: 40 }}>
          <p style={heading}>If you know someone</p>
          <Say gap={8}>Send them your link. If they become a client, you get {SHARE_PCT}% of our profit on every invoice they pay, as credit or as a payout.</Say>
          <Say gap={8}>
            <Link href={linkUrl(link.id)} className="m-ink" style={ink}>
              {linkText(link.id)}
            </Link>
          </Say>
        </div>
      )}
      {quote && (
        <div style={{ marginTop: 40 }}>
          <p style={heading}>One favour</p>
          <Say gap={8}>We&apos;d like to quote you on our site, like this. Change the words if they aren&apos;t yours, or say no. We use them only if you approve them.</Say>
          <Quoted quote={quote} />
        </div>
      )}
      <Action label="Open your handover" url={p.url} note="It stays on your project page." />
    </Letter>
  );
}

export const quoteSubject = "Can we quote you?";

export function QuoteEmail({ base, contact, title, quote, sign, url }: { base: string; contact: string; title: string; quote: Words; sign: Signed; url: string }) {
  return (
    <Letter base={base} preview={`"${quote.words}"`} about={title} statement={quoteSubject} lead={`Hi ${firstName(contact)}, we'd like to put this on our site. We use it only if you approve the words.`} signature={sign}>
      <div style={{ marginTop: 24 }}>
        <Quoted quote={quote} />
      </div>
      <Action label="Approve or change it" url={`${url}#quote`} note="You can say no there too." />
    </Letter>
  );
}
