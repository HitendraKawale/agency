// "Priya invited you to refer people to us." (lib/jobs/referral-invite.ts sends it, 10 s after the crew says yes), drawn as the
// Doop frame "W9 Email": their link on the card, with the photo of whoever invited them, and the way in to make their card.
import { firstName } from "@/lib/platform/format";
import { Action, artOf, Card, Letter, type Signed } from "./parts";

export type ReferralInviteProps = {
  base: string;
  name: string;
  email: string;
  /** who invited them */
  by: string;
  /** their link, as it is read out */
  link: string;
  /** the inviter's photo for email, or null */
  photo: string | null;
  sign: Signed;
  url: string;
  /** the crew sent them their joining link, so nobody "put their name forward" and there's no address on it yet */
  joining?: boolean;
};

export const referralInviteSubject = (by: string) => `${firstName(by)} invited you to refer people to Blank`;

export default function ReferralInviteEmail({ base, name, email, by, link, photo, sign, url, joining = false }: ReferralInviteProps) {
  const who = firstName(by);
  const [host, path] = [link.slice(0, link.indexOf("/r/")), link.slice(link.indexOf("/r/"))];
  return (
    <Letter
      base={base}
      preview={joining ? "Open this to get your own link." : `${by} put your name forward. Here's your own link.`}
      about="Referrals"
      statement={`${who} invited you\nto refer people to us.`}
      lead={`Hi ${firstName(name)}, ${joining ? `${who} would like you to send people our way.` : `${by} put your name forward and we said yes.`} Anyone who writes to us through your link is counted as yours, and you get a cut of every invoice they pay, for as long as they stay.`}
      signature={sign}
      foot={`If you don't know ${who}, ignore this. The link does nothing until someone writes to us through it.`}
    >
      <Card base={base} name={`${host}\n${path}`} sub="Your link" fields={[["You get", "A cut of what they pay"], ["For", "As long as they stay"], ["Invited by", who]]} icon={photo} art={artOf(base, 0, 1)} />
      <Action label={joining ? "Join" : "Make your card"} url={url} note={`${joining ? "It works once, and it's only for you." : `Sign in with ${email}.`} There's no password: we email you a code each time. You'll see your link, what you've earned, and the people you've sent us.`} />
    </Letter>
  );
}
