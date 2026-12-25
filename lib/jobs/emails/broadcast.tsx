// A broadcast (lib/jobs/broadcast.ts sends it, and /admin/broadcasts previews it). It reads as a letter: what we wrote, then
// who it is from, why they have it and how to stop them.
import { Fragment } from "react";
import { Body, Container, Head, Html, Link, Preview, Text } from "react-email";
import { opening, paragraphs, type Run } from "@/lib/broadcasts/body";
import type { Person } from "@/lib/broadcasts/audience";
import { font, grey } from "./parts";

export type BroadcastProps = { body: string; /** the reader's name */ reader: string; /** who in the crew sent it */ from: string; as: Person["as"]; /** our postal address, on one line */ address: string | null; unsubscribeUrl: string };

const why: Record<Person["as"], string> = { client: "You get this because we have worked on a project with you.", referrer: "You get this because you send people our way." };
const ink = { color: "#000000", textDecoration: "underline" } as const;

const Line = ({ runs }: { runs: Run[] }) =>
  runs.map((r, i) =>
    r.href ? (
      <Link key={i} href={r.href} style={ink}>
        {r.text}
      </Link>
    ) : (
      <Fragment key={i}>{r.text}</Fragment>
    ),
  );

export default function Broadcast({ body, reader, from, as, address, unsubscribeUrl }: BroadcastProps) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{opening(body, reader)}</Preview>
      <Body style={{ margin: 0, backgroundColor: "#ffffff", color: "#000000", fontFamily: font }}>
        <Container style={{ maxWidth: 560, margin: 0, padding: 24 }}>
          {paragraphs(body, reader).map((p, i) => (
            <Text key={i} style={{ margin: i ? "16px 0 0" : 0, fontSize: 15, lineHeight: "24px", overflowWrap: "anywhere" }}>
              {p.map((line, n) => (
                <Fragment key={n}>
                  {n > 0 && <br />}
                  <Line runs={line} />
                </Fragment>
              ))}
            </Text>
          ))}
          <Text style={{ margin: "48px 0 0", fontSize: 12, lineHeight: "18px", color: grey }}>
            From {from} at BLANK,{" "}
            <Link href="https://www.blankinterfaces.com" style={{ color: grey, textDecoration: "underline" }}>
              blankinterfaces.com
            </Link>
            . {why[as]}
            <br />
            <Link href={unsubscribeUrl} style={{ color: grey, textDecoration: "underline" }}>
              Unsubscribe
            </Link>
            {address && (
              <>
                <br />
                BLANK, {address}
              </>
            )}
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
