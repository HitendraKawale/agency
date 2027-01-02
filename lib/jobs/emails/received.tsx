// The first email someone gets from us, within a minute of sending a request (Doop page "Taking on a request", "Meera 2"):
// we have it, and the day they hear back. It repeats nothing they typed but a name and a company that read as names,
// because anyone can put someone else's address in the form (lib/jobs/received.ts).
import { eveningOf } from "@/lib/requests/promise";
import { shortDate } from "@/lib/platform/format";
import { blankSign } from "../sign";
import { Action, artOf, Card, Letter, Say } from "./parts";

export type ReceivedProps = { base: string; first: string | null; company: string | null; email: string; /** "2 Dec, 09:12" */ sent: string; answerByIso: string; url: string | null };

const named = (line: string, first: string | null) => (first ? `${line}, ${first}` : line);
export const receivedSubject = (first: string | null) => named("We've got your request", first);

export default function Received({ base, first, company, email, sent, answerByIso, url }: ReceivedProps) {
  const evening = eveningOf(answerByIso);
  return (
    <Letter
      base={base}
      preview={`You'll hear from one of us by ${evening}.`}
      about={company ?? "Your request"}
      statement={`${receivedSubject(first)}.`}
      lead={`You'll hear from one of us by ${evening}, whether it's a yes, a question or a no.`}
      foot={`This went to ${email} because a request came in from it. If that wasn't you, ignore it and nothing happens.`}
      signature={blankSign(base, "Reply and it reaches us.")}
    >
      <Card base={base} name="Your request" sub={company ?? "blankinterfaces.com"} fields={[["Sent", sent], ["You hear by", `${evening.slice(0, 3)} ${shortDate(answerByIso)}`]]} icon={null} art={artOf(base, 0.8, 0.2)} />
      {url && <Action label="Follow your request" url={url} />}
      <Say gap={36}>Forgot something, or have a file to show us? Reply to this email and it goes with your request.</Say>
    </Letter>
  );
}
