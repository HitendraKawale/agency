// The daily digest of project requests (lib/jobs/digest.ts sends it), drawn as the Doop frame "D23 Crew digest": who it is
// for, with their crew card when the inbox is someone's in the crew, then one entry per request with a reply link that
// starts the answer. `requests` are the newest few; `total` counts every request since the last digest.
import { Link } from "react-email";
import { blankSign } from "../sign";
import { Item, Letter, Person, Small } from "./parts";

export type DigestRequest = { id: number; at: Date; name: string; email: string; company: string; details: string; country: string };
export type DigestProps = { base: string; requests: readonly DigestRequest[]; total: number; /** whose inbox it is, when that is someone in the crew */ reader: { name: string; card: string } | null };

const first = (name: string) => name.split(/\s+/)[0] ?? name;
const time = (at: Date) => at.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) + " IST";
const replyTo = (r: DigestRequest) => `mailto:${r.email}?subject=${encodeURIComponent("Your project request")}&body=${encodeURIComponent(`Hi ${first(r.name)},\n\n`)}`;

export default function Digest({ base, requests, total: n, reader }: DigestProps) {
  const rest = n - requests.length;
  return (
    <Letter
      base={base}
      preview={requests.map((r) => r.name).join(", ")}
      about="Crew"
      statement={`${n} project request${n === 1 ? "" : "s"}.`}
      lead={rest > 0 ? `Since the last digest. The newest ${requests.length} are below; the other ${rest} are in pnpm blank requests.` : "Since the last digest, newest first."}
      signature={blankSign(base, "Every request, older ones too, is in pnpm blank requests.")}
    >
      {reader && (
        <div style={{ marginTop: 28 }}>
          <Person card={reader.card} initials="" name={`For ${reader.name}`} meta="The 09:00 digest" />
        </div>
      )}
      {requests.map((r, i) => (
        <div key={r.id}>
          <Item title={r.company ? `${r.name}, ${r.company}` : r.name} meta={`${r.email}${r.country ? ` · ${r.country}` : ""} · ${time(r.at)}`} body={r.details} gap={i === 0 ? 36 : 28} />
          <Small>
            <Link href={replyTo(r)} className="m-ink" style={{ color: "#ffffff", textDecoration: "underline", textUnderlineOffset: 3 }}>
              Reply to {first(r.name)}
            </Link>
          </Small>
        </div>
      ))}
    </Letter>
  );
}
