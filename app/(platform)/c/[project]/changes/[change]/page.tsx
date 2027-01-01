import { notFound, redirect } from "next/navigation";
import { AnswerChange } from "@/components/platform/changes/answer";
import { ChangeAnswer } from "@/components/platform/portal/actions";
import { ChangeLine, SubHeader } from "@/components/platform/portal/parts";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { Message } from "@/components/platform/thread";
import { capital, changeGlyph, changeLine, endMove, inDays, isWaiting, priceMove, type Change } from "@/lib/changes/change";
import { takesAnswers, type PortalProject } from "@/lib/db/portal";
import { clientProject } from "@/lib/platform/fixtures/portal";
import { daysBetween, firstName, formatRupees, shortDate } from "@/lib/platform/format";
import { deskOpen } from "@/lib/server/desk";
import { portalFixtures } from "@/lib/platform/gate";
import { gstShort } from "@/lib/platform/tax";
import { openProject } from "@/lib/server/portal";
import "@/components/platform/changes/changes.css";

type Props = { params: Promise<{ project: string; change: string }>; searchParams: Promise<{ today?: string }> };

export const metadata = { title: "Change" };

/**
 * A priced change (C7): what it does to the price and the end date, why, from the crew, and the client's answer. Until they
 * answer, work carries on as agreed. The fixtures (development, a pinned `?today=`) are the Doop frame as drawn.
 */
export default async function ChangePage({ params, searchParams }: Props) {
  const [{ project, change: id }, { today }] = await Promise.all([params, searchParams]);
  if (deskOpen()) redirect(`/c/${project}`);
  if (portalFixtures(today)) return <FixtureChange project={project} id={id} today={today} />;
  const { project: p, viewer } = await openProject(project, `/changes/${id}`);
  const change = p.changes.find((c) => String(c.id) === id);
  if (!change) notFound();
  return <LiveChange project={p} change={change} looking={viewer.kind === "crew"} />;
}

function LiveChange({ project: p, change: c, looking }: { project: PortalProject; change: Change; looking: boolean }) {
  const waiting = isWaiting(c);
  const signed = p.proposal?.signed;
  const price = c.pricePaise ?? 0;
  const total = signed ? priceMove(signed, p.changes, c) : null;
  const move = p.work && endMove(p.work, c.days);
  return (
    <main className="pf-c-page pf-ch-page">
      <SubHeader back={p.work?.title || p.name} href={`/c/${p.id}`} client={p.clientName} title={c.title}>
        {!waiting && (
          <p className="pf-ch-standing">
            <StatusGlyph state={changeGlyph[c.state]} />
            {changeLine(c, null)}
          </p>
        )}
      </SubHeader>
      <div className="pf-c-changes">
        {waiting && total ? (
          <ChangeLine tone="attention" label="Price" before={formatRupees(total.fromPaise)} after={formatRupees(total.toPaise)} delta={`${formatRupees(price)} more. ${gstShort}`} />
        ) : (
          <Fact label="Price" value={formatRupees(price)} sub={gstShort} />
        )}
        {waiting && move ? (
          <ChangeLine tone="attention" label={`${move.phase} ends`} before={shortDate(move.fromIso)} after={shortDate(move.toIso)} delta={`${capital(inDays(c.days))} later`} />
        ) : (
          <Fact label="Dates" value={c.days ? `${capital(inDays(c.days))} later` : "Nothing moves"} />
        )}
      </div>
      <div className="pf-c-note">
        <Message state="sent" initials={c.by.initials} author={c.by.name} when={shortDate(c.sentIso ?? p.todayIso)} body={c.body} />
      </div>
      {waiting && takesAnswers(p) && <AnswerChange projectId={p.id} id={c.id} toIso={move?.toIso ?? null} disabled={looking} />}
      {waiting && !takesAnswers(p) && <p className="pf-c-text">This project is {p.step}. Reply to any of our emails to reach us.</p>}
      {waiting && <p className="pf-c-small">We start on it once you accept, and it gets its own invoice. Until you answer, the rest carries on as agreed.</p>}
      {c.state === "declined" && <p className="pf-c-small">Nothing changed. If you want it after all, tell {firstName(c.by.name)} and you get a new price.</p>}
      {c.state === "withdrawn" && <p className="pf-c-small">Nothing changed, and there is nothing for you to do.</p>}
      <p className="pf-c-small">This isn&apos;t in what you signed. {c.basis}. Fixes to anything in your proposal are never charged.</p>
    </main>
  );
}

/** A ChangeLine with nothing to compare. */
function Fact({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="cl" data-pf="ChangeLine" data-tone="none">
      <span className="cll">{label}</span>
      <div className="clv">
        <span className="cla">{value}</span>
      </div>
      <span className="cld">{sub}</span>
    </div>
  );
}

/** The frame as it was drawn, on the fixtures. */
function FixtureChange({ project, id, today }: { project: string; id: string; today?: string }) {
  const found = clientProject(project, today);
  const change = found?.client.changes.find((c) => c.id === id);
  if (!found || !change) notFound();
  const { row, overview } = found;
  const price = row.valuePaise ?? 0;
  return (
    <main className="pf-c-page">
      <SubHeader back={overview.headline} href={`/c/${row.id}${today ? `?today=${today}` : ""}`} client={row.name} title={change.title} />
      <div className="pf-c-changes">
        <ChangeLine tone="attention" label="Price" before={formatRupees(price)} after={formatRupees(price + change.pricePaise)} delta={`${formatRupees(change.pricePaise)} more, plus GST`} />
        <ChangeLine tone="attention" label="Go live" before={shortDate(change.goLive.fromIso)} after={shortDate(change.goLive.toIso)} delta={`${capital(inDays(daysBetween(change.goLive.fromIso, change.goLive.toIso)))} later`} />
      </div>
      <div className="pf-c-note">
        <Message state="sent" initials={change.note.initials} author={change.note.author} when={shortDate(change.note.whenIso)} body={change.note.body} />
      </div>
      <ChangeAnswer newDate={shortDate(change.goLive.toIso)} notNow={change.meanwhile} />
      <p className="pf-c-small">
        Until you answer, {change.meanwhile} for {shortDate(change.goLive.fromIso)}.
      </p>
    </main>
  );
}
