// "Hindi on the booking flow, ₹38,000" (lib/jobs/change.ts sends it), drawn as the Doop frame "D6 Change priced": what they
// get, and a card with the price, what it does to the end date and what the project comes to. And the one that says it is
// built and can be tried.
import { endMove, type Change } from "@/lib/changes/change";
import { firstName, formatRupees, shortDate } from "@/lib/platform/format";
import { gstShort } from "@/lib/platform/tax";
import type { Work } from "@/lib/work/plan";
import { Action, artOf, Card, Letter, Small, Typed, type Signed } from "./parts";

export type ChangeEmailProps = {
  base: string;
  change: Pick<Change, "title" | "body" | "basis" | "days"> & { pricePaise: number };
  /** the project's own title */
  project: string;
  contact: string;
  /** what the project comes to with it; null by the month */
  total: { fromPaise: number; toPaise: number } | null;
  move: ReturnType<typeof endMove>;
  icon: string | null;
  sign: Signed;
  url: string;
};

export const changeSubject = (c: { title: string; pricePaise: number }) => `${c.title}, ${formatRupees(c.pricePaise)}`;

export function ChangeEmail({ base, change: c, project, contact, total, move, icon, sign, url }: ChangeEmailProps) {
  const price = formatRupees(c.pricePaise);
  const fields = [
    ...(move ? [[`${move.phase} ends`, shortDate(move.toIso)] as const, ["Was", shortDate(move.fromIso)] as const] : [["Dates", "Nothing moves"] as const]),
    ...(total ? [["Project comes to", formatRupees(total.toPaise)] as const] : []),
  ];
  return (
    <Letter
      base={base}
      preview={`${price}${move ? `, and ${move.phase} ends on ${shortDate(move.toIso)}` : ""}. We start once you accept.`}
      about={project}
      statement={c.title.endsWith(".") ? c.title : `${c.title}.`}
      lead={`Hi ${firstName(contact)}, here's what it costs. We start on it once you accept, and until you answer, the rest carries on as agreed.`}
      signature={sign}
    >
      <Card base={base} name={price} sub="A change, not in what you signed" fields={fields} icon={icon} art={artOf(base, 0.8, 0.1)} />
      <Typed body={c.body} first={36} />
      <Small gap={12}>
        {gstShort} This isn&apos;t in what you signed. {c.basis}. Fixes to anything in your proposal are never charged.
      </Small>
      <Action label="Accept or say not now" url={url} />
    </Letter>
  );
}

export const readySubject = (title: string) => `${title} is ready to try`;

export function ReadyEmail({ base, change: c, work, icon, sign, url }: { base: string; change: Pick<Change, "title" | "body" | "basis" | "answered">; work: Pick<Work, "title">; icon: string | null; sign: Signed; url: string }) {
  return (
    <Letter base={base} preview={`${sign.name} finished it and asks you to try it.`} about={work.title} statement={`${c.title} is\nready to try.`} lead={`${sign.name} finished it. It counts as done once you say it's right.`} signature={sign}>
      <Card base={base} name={c.title} sub="A change you accepted" fields={c.answered ? [["Accepted", shortDate(c.answered.dayIso)] as const] : []} icon={icon} art={artOf(base, 0.9, 0.1)} />
      <Typed body={c.body} first={36} />
      <Action label="Open the project" url={url} note="Say it's right there, or tell us what isn't." />
    </Letter>
  );
}
