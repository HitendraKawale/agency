// The emails about the work (lib/jobs/work.ts sends them), drawn as the Doop frames D2 to D5: an update that is At risk or
// Late, the Tuesday and Friday digest, a phase to approve, and something they sent that we don't have. The card's art lights
// the phase it is about: the phases before it grey, the ones after it nearly black.
import { inDays } from "@/lib/changes/change";
import { daysBetween, shortDate } from "@/lib/platform/format";
import { rangeLabel } from "@/lib/proposals/content";
import { currentPhase, healthWord, phaseLine, statusLine, updateTitle, type Work, type WorkPhase, type WorkUpdate } from "@/lib/work/plan";
import { Action, artOf, Card, Item, Letter, Quote, type Signed } from "./parts";

type About = { base: string; work: Work; icon: string | null; sign: Signed; url: string };

/** "21 Nov, 18:20 IST" */
const moment = (iso: string) => {
  const at = new Date(iso);
  const part = (o: Intl.DateTimeFormatOptions) => at.toLocaleString("en-GB", { timeZone: "Asia/Kolkata", ...o });
  return `${part({ day: "numeric", month: "short" })}, ${part({ hour: "2-digit", minute: "2-digit" })} IST`;
};

/** The card's art for phase `id`: the phases before it grey, it in colour, the rest dark. */
export function phaseArt(base: string, work: Work, id: string | null | undefined): string {
  const n = Math.max(1, work.phases.length);
  const at = work.phases.findIndex((p) => p.id === id);
  if (at < 0) return artOf(base, work.phases.filter((p) => p.state === "done").length / n, 0);
  return artOf(base, at / n, 1 / n);
}

const lastEnd = (w: Work) => w.phases.at(-1)?.endIso ?? null;
const sentence = (s: string) => (s.endsWith(".") ? s : `${s}.`);
const NOTE = "Questions about it go in Messages on the project page, so the whole crew sees them.";

export function UpdateEmail({ update: u, base, work, icon, sign, url }: About & { update: WorkUpdate }) {
  const phase = work.phases.find((p) => p.id === u.phaseId);
  const agreed = phase?.agreedEndIso ?? null;
  const late = u.movedTo && agreed ? daysBetween(agreed, u.movedTo) : 0;
  const lead = u.movedTo ? `${u.phase} now ends ${shortDate(u.movedTo)}.${agreed && agreed !== u.movedTo ? ` The agreed end was ${shortDate(agreed)}.` : ""}` : phase ? `${u.phase} runs ${rangeLabel(phase.startIso, phase.endIso)}.` : sentence(work.title);
  const fields = [["Phase", u.phase] as const, ...(agreed ? [["Agreed end", shortDate(agreed)] as const] : []), ["Posted", shortDate(u.dayIso)] as const];
  return (
    <Letter base={base} preview={u.body} about={work.title} statement={sentence(updateTitle({ ...u, movedTo: null }))} lead={lead} signature={sign} foot="You get one of these when a date on your project is at risk or late.">
      <Card base={base} name={u.movedTo ? shortDate(u.movedTo) : healthWord[u.health]} sub={late > 0 ? `${u.phase} may end ${inDays(late)} later` : work.title} fields={fields} icon={icon} art={phaseArt(base, work, u.phaseId)} />
      <Item title={u.author} meta={moment(u.atIso)} body={u.body} gap={36} />
      <Action label="Open the project" url={url} note={NOTE} />
    </Letter>
  );
}

export const digestSubject = (updates: readonly WorkUpdate[], title: string) => (updates.length === 1 && updates[0] ? updateTitle(updates[0]) : `${updates.length} updates on ${title}`);

/** What we posted since the last one, the newest first. */
export function UpdatesEmail({ updates, base, work, icon, sign, url }: About & { updates: WorkUpdate[] }) {
  const [only] = updates;
  if (!only) return null;
  const one = updates.length === 1;
  const now = currentPhase(work);
  const live = lastEnd(work);
  const fields = [["Since last time", one ? "1 update" : `${updates.length} updates`] as const, ...(now?.endIso ? [[`${now.name} ends`, shortDate(now.endIso)] as const] : []), ...(live ? [["Live by", shortDate(live)] as const] : [])];
  return (
    <Letter base={base} preview={only.body} about={work.title} statement={one ? sentence(updateTitle(only)) : `${updates.length} updates.`} lead={statusLine(work) ?? sentence(work.title)} signature={sign} foot="We send this on Tuesdays and Fridays, when there is something new.">
      <Card base={base} name={healthWord.ontrack} sub={phaseLine(work) ?? work.title} fields={fields} icon={icon} art={phaseArt(base, work, now?.id)} />
      {updates.map((u, i) => (
        <Item key={u.id} title={u.author} meta={moment(u.atIso)} body={u.body} gap={i === 0 ? 36 : 28} />
      ))}
      <Action label="Open the project" url={url} note={NOTE} />
    </Letter>
  );
}

export const approvalSubject = (phase: string) => `${phase} is ready for you to approve`;

export function ApprovalEmail({ phase, next, base, work, icon, sign, url }: About & { phase: WorkPhase; next: WorkPhase | undefined }) {
  const at = work.phases.findIndex((p) => p.id === phase.id);
  const live = lastEnd(work);
  const fields = [
    ["Ran", rangeLabel(phase.startIso, phase.endIso)] as const,
    ["Next", next ? (next.startIso ? `${next.name}, ${shortDate(next.startIso)}` : next.name) : "Handover"] as const,
    ...(live ? [["Live by", shortDate(live)] as const] : []),
  ];
  return (
    <Letter
      base={base}
      preview={`${sign.name} asks you to look at ${phase.name} and approve it.${next ? ` Once you do, ${next.name} starts.` : ""}`}
      about={work.title}
      statement={`${phase.name} is ready\nfor you to approve.`}
      lead={`${phase.name} is done.${next ? ` Once you approve it, ${next.name} starts${next.startIso ? ` on ${shortDate(next.startIso)}` : ""}.` : ""}`}
      signature={sign}
    >
      <Card base={base} name={phase.name} sub={`Phase ${at + 1} of ${work.phases.length}`} fields={fields} icon={icon} art={phaseArt(base, work, phase.id)} />
      {phase.lines.length > 0 && (
        <Item title={`What ${phase.name} covers`} meta="" body={phase.lines.join("\n")} gap={36} />
      )}
      <Action label={`Look at ${phase.name}`} url={url} note="Approve it there, or tell us what isn't right." />
    </Letter>
  );
}

export const missingSubject = (need: string) => `We don't have this yet: ${need}`;

export function MissingEmail({ need, note, base, work, sign, url }: Omit<About, "icon"> & { need: { label: string; dateIso: string | null }; note: string }) {
  return (
    <Letter
      base={base}
      preview={`${sign.name} looked and couldn't find it.`}
      about={work.title}
      statement={`We don't have this yet:\n${need.label}`}
      lead={`You told us it was sent. ${sign.name} looked and couldn't find it.${need.dateIso ? ` We asked for it by ${shortDate(need.dateIso)}.` : ""}`}
      signature={sign}
    >
      {note && <Quote meta="You wrote:" body={note} />}
      <Action label="Open the project" url={url} note="Send it again there, then tell us where it is." />
    </Letter>
  );
}
