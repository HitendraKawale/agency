// A broadcast (lib/jobs/broadcast.ts sends it, and /admin/broadcasts previews it), drawn as the Doop frame "D26 Broadcast".
// A letter from a person, so no card and no headline: what we wrote, their own card, then why they have it, how to stop
// them, and our postal address.
import { Fragment } from "react";
import { Link } from "react-email";
import { opening, paragraphs, type Run } from "@/lib/broadcasts/body";
import type { Person } from "@/lib/broadcasts/audience";
import { Letter, type Signed } from "./parts";

export type BroadcastProps = { base: string; body: string; /** the reader's name */ reader: string; sign: Signed; as: Person["as"]; /** our postal address, on one line */ address: string | null; unsubscribeUrl: string };

const why: Record<Person["as"], string> = { client: "You get this because we have worked on a project with you.", referrer: "You get this because you send people our way." };
const ink = { color: "inherit", textDecoration: "underline", textUnderlineOffset: 3 } as const;

const Line = ({ runs }: { runs: Run[] }) =>
  runs.map((r, i) =>
    r.href ? (
      <Link key={i} href={r.href} className="m-ink" style={ink}>
        {r.text}
      </Link>
    ) : (
      <Fragment key={i}>{r.text}</Fragment>
    ),
  );

export default function Broadcast({ base, body, reader, sign, as, address, unsubscribeUrl }: BroadcastProps) {
  return (
    <Letter
      base={base}
      preview={opening(body, reader)}
      about="From Blank"
      signature={sign}
      foot={
        <>
          From {sign.name} at BLANK, blankinterfaces.com. {why[as]}{" "}
          <Link href={unsubscribeUrl} className="m-muted" style={ink}>
            Unsubscribe
          </Link>
          {address && (
            <>
              <br />
              BLANK, {address}
            </>
          )}
        </>
      }
    >
      {paragraphs(body, reader).map((p, i) => (
        <p key={i} style={{ margin: i ? "16px 0 0" : 0, fontSize: 16, lineHeight: "24px", overflowWrap: "anywhere" }}>
          {p.map((line, n) => (
            <Fragment key={n}>
              {n > 0 && <br />}
              <Line runs={line} />
            </Fragment>
          ))}
        </p>
      ))}
    </Letter>
  );
}
