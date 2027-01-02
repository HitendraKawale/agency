// Something is broken, and it is mended (lib/jobs/problem.ts sends both). The first is to us and says what they wrote, whether
// people can still use the site, and when we said they would hear. The second is to them: what we changed, and does it work.
import { firstName, istDate, shortDate } from "@/lib/platform/format";
import { eveningOf } from "@/lib/requests/promise";
import { Action, artOf, Card, Letter, Quote, Say, type Signed } from "./parts";

type About = { base: string; project: string; /** what they wrote */ body: string; /** what came with it: "Sent a photo" */ sent: string | null; icon: string | null; url: string; sign: Signed };

const clock = (at: Date) => at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
const moment = (at: Date) => `${shortDate(istDate(at))}, ${clock(at)}`;
/** Their words as a title: the first line, cut where a word ends. */
function short(body: string): string | null {
  const line = body.trim().split("\n")[0] ?? "";
  if (line.length <= 60) return line || null;
  return `${line.slice(0, 60).replace(/\s+\S*$/, "")}…`;
}

export const brokenSubject = (project: string, blocking: boolean) => (blocking ? `${project}: nobody can use the site` : `${project}: something is broken`);

export function BrokenEmail({ base, who, project, body, sent, blocking, byIso, at, led, icon, url, sign }: About & { who: string; blocking: boolean; byIso: string; at: Date; /** it went to whoever leads the project, not to every admin */ led: boolean }) {
  const first = firstName(who);
  const evening = eveningOf(byIso);
  return (
    <Letter
      base={base}
      preview={body || sent || `${first} says something is broken.`}
      about={project}
      statement={blocking ? "Nobody can use\nthe site." : "Something is broken."}
      lead={`${first} told us at ${clock(at)}, and was told they'd hear by ${evening}.`}
      foot={led ? "You get this because you lead the project." : "Every admin gets this, because nobody leads the project yet."}
      signature={sign}
    >
      <Card base={base} name={project} sub={blocking ? "The site can't be used" : "People can still use the site"} fields={[["Told us", moment(at)], ["Hears by", `${evening.slice(0, 3)} ${shortDate(byIso)}`]]} icon={icon} art={artOf(base, 0, 1)} />
      {body && <Quote meta={`${first} wrote:`} body={body} />}
      {sent && <Say gap={body ? 16 : 36}>{`${sent} with it.`}</Say>}
      <Action label="Open it in the Inbox" url={url} />
    </Letter>
  );
}

export const fixedSubject = (body: string) => (short(body) ? `Fixed: ${short(body)}` : "Fixed: what you sent us");

export function FixedEmail({ base, project, body, sent, note, reportedAt, fixedAt, icon, url, sign }: About & { note: string; reportedAt: Date; fixedAt: Date }) {
  return (
    <Letter base={base} preview={note || "Have a look, and tell us if it works for you."} about={project} statement={"It's fixed.\nDoes it work for you?"} lead={note || `${firstName(sign.name)} fixed what you told us about.`} signature={sign}>
      <Card base={base} name={project} sub="Fixed" fields={[["You told us", moment(reportedAt)], ["Fixed", moment(fixedAt)]]} icon={icon} art={artOf(base, 0.8, 0.2)} />
      <Quote meta="You wrote:" body={body || `${sent ?? "What you sent"}.`} />
      <Action label="Tell us if it works" url={url} note="If it's still broken, say so there and it comes straight back to us." />
    </Letter>
  );
}
