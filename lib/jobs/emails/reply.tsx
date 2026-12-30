// A crew member's reply (lib/jobs/reply.ts sends it to a client, lib/jobs/applicant.ts to someone who applied), drawn as
// the Doop frame "D17 Reply". A letter from a person, so it has no card and no headline: what they wrote, the link into
// /c when there is one, what the client wrote under it so the answer has its context in any mail app, and their own card.
import { Action, Letter, Quote, Typed, type Signed } from "./parts";

export type ReplyProps = {
  base: string;
  body: string;
  /** the client, or "Your application" */
  about: string;
  sign: Signed;
  /** what they wrote to us, quoted under the answer */
  wrote: { details: string; at: Date } | null;
  /** their proposal in /c, when that is what they asked about */
  proposalUrl: string | null;
  /** their messages in /c, when it is about the work instead */
  messagesUrl?: string;
};

const day = (at: Date) => at.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" });

export const SUBJECT = "Your project request";

export default function Reply({ base, body, about, sign, wrote, proposalUrl, messagesUrl }: ReplyProps) {
  const open = messagesUrl ? { label: "Open your messages", url: messagesUrl } : proposalUrl ? { label: "Open your proposal", url: proposalUrl } : null;
  return (
    <Letter base={base} preview={body.slice(0, 140)} about={about} signature={sign}>
      <Typed body={body} first={0} />
      {open && <Action {...open} />}
      {wrote && <Quote meta={`You wrote on ${day(wrote.at)}:`} body={wrote.details} gap={48} />}
    </Letter>
  );
}
