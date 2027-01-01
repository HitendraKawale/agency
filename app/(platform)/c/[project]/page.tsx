import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/platform/button";
import { ClientHome } from "@/components/platform/portal/desk/home";
import { PortalAction } from "@/components/platform/portal/actions";
import { IconSheet } from "@/components/platform/portal/icon-sheet";
import { LinkRow, PortalHeader, UpdateCard } from "@/components/platform/portal/parts";
import { Thread } from "@/components/platform/portal/proposal/moment";
import { ApprovePhase, NeedSent } from "@/components/platform/portal/work/sheets";
import { ProjectIcon } from "@/components/platform/primitives";
import { LifecycleStep, PhaseRow, WaitingCard } from "@/components/platform/project";
import { StatusGlyph, type GlyphState } from "@/components/platform/status-glyph";
import type { Viewer } from "@/lib/auth/server";
import { monthlyTotal } from "@/lib/costs/costs";
import { takesAnswers, type PortalProject } from "@/lib/db/portal";
import { endMove, isWaiting, moveLine, withChanges } from "@/lib/changes/change";
import { QuoteCard } from "@/components/platform/portal/handover";
import { fileCount, withHandover } from "@/lib/handover/handover";
import { clientLabel, payLine, stateGlyph } from "@/lib/invoices/list";
import type { InvoiceRecord } from "@/lib/invoices/record";
import { isUnpaid } from "@/lib/invoices/status";
import { clientProject } from "@/lib/platform/fixtures/portal";
import { firstName, formatRupees, istDate, istHour, shortDate } from "@/lib/platform/format";
import { portalFixtures } from "@/lib/platform/gate";
import { lifecycleFromStep, lifecyclePosition, lifecycleSteps, type LifecycleEntry } from "@/lib/platform/lifecycle";
import { rangeLabel, span, total } from "@/lib/proposals/content";
import { initials } from "@/lib/requests/save";
import { clientBooks } from "@/lib/server/invoices";
import { deskOpen } from "@/lib/server/desk";
import { openProject, peekProject } from "@/lib/server/portal";
import { allApproved, askedPhase, needDue, needsNow, nextPhase, statusLine, timeline, updateAnchor, updateTitle } from "@/lib/work/plan";

type Props = { params: Promise<{ project: string }>; searchParams: Promise<{ today?: string }> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ project }, { today }] = await Promise.all([params, searchParams]);
  if (portalFixtures(today)) return { title: clientProject(project, today)?.overview.headline ?? "Your project" };
  return { title: (await peekProject(project))?.name ?? "Your project" };
}

/**
 * The client's Project page (C2). On Postgres it is the project as far as it is stored: where it stands, the
 * proposal, once they have signed the phases with what they owe us and our updates, what they and the crew wrote, and the ten steps; only a project shared with this client opens
 * (lib/db/portal.ts), and the crew sees any project as its client would. On the fixtures (development) it is the
 * whole Doop frame.
 */
export default async function Project({ params, searchParams }: Props) {
  const [{ project }, { today }] = await Promise.all([params, searchParams]);
  if (deskOpen()) return <ClientHome hour={istHour(new Date())} />;
  if (portalFixtures(today)) return <FixtureProject project={project} today={today} />;
  const { project: found, viewer } = await openProject(project);
  const books = await clientBooks(found.id);
  return <LiveProject project={found} viewer={viewer} invoices={books?.invoices ?? []} />;
}

/** Where a stored project stands, in the client's words, with its glyph. */
function standing(p: PortalProject): { glyph: GlyphState; line: string } {
  const handed = p.handover?.sentIso;
  if (p.step === "closed") return handed ? { glyph: "done", line: `Done. Handed over on ${shortDate(handed)}.` } : { glyph: "closed", line: "Closed" };
  if (p.step === "paused") return { glyph: "paused", line: p.quietIso ? `Paused since ${shortDate(p.quietIso)}, until we hear from you.` : "Paused" };
  const who = p.ownerName ? firstName(p.ownerName) : null;
  if (handed) return { glyph: "done", line: `Handed over on ${shortDate(handed)}.` };
  const at = p.work && statusLine(p.work);
  if (p.step === "active" && at) return { glyph: "active", line: at };
  if (p.proposal) {
    const { signed, moment, latest, untilIso } = p.proposal;
    if (signed) return { glyph: "accepted", line: `You accepted the proposal on ${shortDate(signed.dayIso)}.` };
    switch (moment) {
      case "waiting":
        return { glyph: "waiting", line: `${who ? `${who} is` : "We're"} checking on what you asked.` };
      case "answered":
        return { glyph: "proposal", line: "We answered you about the proposal." };
      case "ended":
        return { glyph: "paused", line: `The proposal ended on ${shortDate(untilIso)}.` };
      default:
        return { glyph: "proposal", line: latest.version > 1 ? `Version ${latest.version} of your proposal is ready.` : "Your proposal is ready." };
    }
  }
  return p.ball === "client" ? { glyph: "waiting", line: "We're waiting on your reply to our last email." } : { glyph: "request", line: "Your proposal is next. We'll email you when it's ready." };
}

/** How many updates the page shows; Messages has them all. */
const UPDATES = 3;

/** The one thing to do about the proposal, when the next move is theirs. */
const nextMove = { read: "Read the proposal", changed: "See what changed", answered: "Read the answer", ended: "Ask for new dates" } as const;

function LiveProject({ project: p, viewer, invoices }: { project: PortalProject; viewer: Viewer; /** issued to them, newest first */ invoices: InvoiceRecord[] }) {
  const status = standing(p);
  const { proposal } = p;
  const href = `/c/${p.id}/proposal`;
  const move = proposal && proposal.moment in nextMove ? nextMove[proposal.moment as keyof typeof nextMove] : null;
  const content = proposal?.latest.content;
  const dates = content && span(content);
  const unpaid = invoices.filter((i) => isUnpaid(i.state));
  const { work } = p;
  const stopped = !takesAnswers(p);
  // what they can answer: a phase we asked about, and what they owe us now
  const asked = work && !stopped ? askedPhase(work) : undefined;
  const needs = work && !stopped ? needsNow(work, p.todayIso) : [];
  const priced = stopped ? [] : p.changes.filter(isWaiting);
  // the quote waits for them even once the project is done
  const quote = p.handover?.quote.state === "asked" ? p.handover.quote : null;
  const waiting = needs.length + unpaid.length + priced.length + (asked ? 1 : 0) + (move ? 1 : 0) + (quote ? 1 : 0);
  const started = Boolean(work?.startedIso);
  const looking = viewer.kind === "crew";
  const lastSaid = p.said.at(-1);
  const links = Boolean(proposal && !move) || invoices.length > 0 || p.changes.length > 0 || started || p.costs.lines.length > 0 || p.handover !== null || p.files.length > 0 || p.sharedIso !== null;
  return (
    <main className="pf-c-page">
      <PortalHeader initials={viewer.initials} name={viewer.name} href={looking ? undefined : "/c"} photo={viewer.kind === "client" ? viewer.photo : null} />
      <div className="pf-c-intro">
        {/* its icon, which the client can change (R10); once it is signed the project has a title of its own, and its name goes beside the icon */}
        <p className="pf-c-client">
          <IconSheet projectId={p.id} src={p.icon} domain={p.iconDomain} editable={viewer.kind === "client"} />
          {work?.title && work.title !== p.name ? p.name : p.clientName !== p.name ? p.clientName : null}
        </p>
        <h1 className="pf-c-title">{work?.title || p.name}</h1>
        <p className="pf-c-status">
          <StatusGlyph state={status.glyph} />
          {status.line}
        </p>
      </div>

      {waiting > 0 && (
        <section className="pf-c-section pf-c-first" aria-label="Waiting on you">
          <h2 className="pf-c-h">
            Waiting on you <span>{waiting}</span>
          </h2>
          <div className="pf-c-cards">
            {work && asked && (
              <WaitingCard
                tone="client"
                glyph="waiting"
                title={`${asked.name} is ready for you to approve`}
                body={nextPhase(work) ? `Look through it. ${nextPhase(work)?.name} starts once you approve.` : "Look through it. It is the last phase."}
                action={<ApprovePhase projectId={p.id} phase={asked} next={nextPhase(work)?.name ?? null} crew={p.ownerName && firstName(p.ownerName)} disabled={looking} />}
              />
            )}
            {needs.map((n, i) => (
              <WaitingCard key={n.id} tone="client" glyph={n.dateIso !== null && n.dateIso < p.todayIso ? "overdue" : "waiting"} title={n.label} body={`${needDue(n, p.todayIso)}.`} action={<NeedSent projectId={p.id} need={n} primary={!asked && i === 0} disabled={looking} />} />
            ))}
            {priced.map((c) => {
              const move = work && endMove(work, c.days);
              return (
                <WaitingCard
                  key={`change-${c.id}`}
                  tone="client"
                  glyph="proposal"
                  title={c.title}
                  body={`A change we priced at ${formatRupees(c.pricePaise ?? 0)}. ${move ? moveLine(move) : "No dates move."}`}
                  action={
                    <ButtonLink size="md" tone={!asked && needs.length === 0 ? "primary" : "quiet"} href={`/c/${p.id}/changes/${c.id}`}>
                      Review the price
                    </ButtonLink>
                  }
                />
              );
            })}
            {unpaid.map((i) => (
              <WaitingCard
                key={i.id}
                tone="client"
                glyph={stateGlyph[i.state]}
                title={clientLabel(i)}
                body={payLine(i)}
                action={
                  <ButtonLink size="md" tone="primary" href={`/c/${p.id}/invoices`}>
                    How to pay
                  </ButtonLink>
                }
              />
            ))}
            {proposal && content && dates && move && (
              <WaitingCard
                tone="client"
                glyph="proposal"
                title={content.title}
                body={proposal.canAccept ? `${formatRupees(total(content))}, ${rangeLabel(dates.startIso, dates.endIso)}. Valid until ${shortDate(proposal.untilIso)}.` : `${formatRupees(total(content))}. The dates have to be set again.`}
                action={
                  <ButtonLink size="md" tone="primary" href={href}>
                    {move}
                  </ButtonLink>
                }
              />
            )}
            {p.handover && quote && <QuoteCard projectId={p.id} rev={p.handover.rev} quote={quote} primary={waiting === 1} disabled={looking} />}
          </div>
        </section>
      )}
      {work && (
        <section className={waiting ? "pf-c-section" : "pf-c-section pf-c-first"} aria-label="Timeline">
          <h2 className="pf-c-h">Timeline</h2>
          <div className="pf-c-phases">
            {timeline(work, null).map((phase, i) => (
              <PhaseRow key={work.phases[i]?.id ?? phase.name} phase={phase} />
            ))}
          </div>
        </section>
      )}

      {work && work.updates.length > 0 && (
        <section className="pf-c-section" aria-label="Updates">
          <h2 className="pf-c-h">Updates</h2>
          <div className="pf-c-updates">
            {work.updates.slice(0, UPDATES).map((u) => (
              <div key={u.id}>
                <UpdateCard initials={u.initials} author={u.author} date={shortDate(u.dayIso)} title={updateTitle(u)} body={u.body} />
                {!stopped && (
                  <div className="pf-c-reply">
                    <ButtonLink href={`/c/${p.id}/messages?about=${encodeURIComponent(updateAnchor(u))}`}>Reply</ButtonLink>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {links && (
        <nav className="pf-c-links" aria-label="More about this project">
          {p.handover?.sentIso && <LinkRow href={`/c/${p.id}/handover`} icon="check" label="Handover" meta={shortDate(p.handover.sentIso)} />}
          {p.files.length > 0 && <LinkRow href={`/c/${p.id}/files`} icon="board" label="Files" meta={fileCount(p.files.length)} />}
          {started && <LinkRow href={`/c/${p.id}/messages`} icon="mail" label="Messages" meta={lastSaid ? `${lastSaid.from === "crew" ? firstName(lastSaid.name) : looking ? firstName(lastSaid.name) : "You"}, ${shortDate(istDate(new Date(lastSaid.atIso)))}` : "Write to us"} />}
          {proposal && !move && <LinkRow href={href} icon="file" label="Proposal" meta={proposal.signed ? `Signed ${shortDate(proposal.signed.dayIso)}` : `Version ${proposal.latest.version}`} />}
          {p.changes.length > 0 && <LinkRow href={`/c/${p.id}/changes`} icon="decision" label="Changes" meta={priced.length ? `${priced.length} ${priced.length === 1 ? "needs" : "need"} your answer` : `${p.changes.length}`} />}
          {invoices.length > 0 && <LinkRow href={`/c/${p.id}/invoices`} icon="invoice" label="Invoices" meta={unpaid.length ? `${unpaid.length} due` : "All paid"} />}
          {p.sharedIso && <LinkRow href={`/c/${p.id}/people`} icon="user" label="People" meta={p.people === 0 ? "Just you" : `You and ${p.people} more`} />}
          {p.costs.lines.length > 0 && <LinkRow href={`/c/${p.id}/costs`} icon="calendar" label="Monthly costs" meta={`${formatRupees(monthlyTotal(p.costs.lines))} a month${p.costs.launchedIso ? ` from ${shortDate(p.costs.launchedIso)}` : ""}`} />}
        </nav>
      )}

      {p.requests.length > 0 && (
        <section className={proposal || invoices.length || work ? "pf-c-section" : "pf-c-section pf-c-first"} aria-label="Your request">
          <h2 className="pf-c-h">Your request</h2>
          <div className="pf-c-updates">
            {p.requests.map((r) => (
              <UpdateCard key={r.atIso + r.details} initials={initials(r.name)} author={r.name} date={shortDate(r.atIso)} body={r.details} />
            ))}
          </div>
        </section>
      )}

      {/* once work is on they have a page of their own */}
      {!started && p.said.length > 0 && (
        <section className="pf-c-section" aria-label="Messages">
          <h2 className="pf-c-h">Messages</h2>
          <Thread said={p.said} viewer={viewer} nowIso={new Date().toISOString()} />
        </section>
      )}

      <Steps entries={withHandover(withChanges(lifecycleFromStep(p, "client"), p.changes, null), { sentIso: p.handover?.sentIso ?? null, openedIso: null, finished: work !== null && allApproved(work), paused: p.step === "paused" }, null)} />

      <p className="pf-c-foot">Reply to any of our emails and it reaches the whole crew.</p>
    </main>
  );
}

function Steps({ entries, facts }: { entries: LifecycleEntry[]; facts?: Partial<Record<LifecycleEntry["id"], string>> }): ReactNode {
  const position = lifecyclePosition(entries);
  return (
    <section className="pf-c-section" aria-label="Steps">
      <h2 className="pf-c-h">
        Steps
        {position && (
          <span>
            {position} of {lifecycleSteps.length}
          </span>
        )}
      </h2>
      <ol className="pf-c-steps">
        {entries.map((e, i) => (
          <LifecycleStep key={e.id} entry={e} number={i + 1} tone="client" fact={facts?.[e.id]} />
        ))}
      </ol>
    </section>
  );
}

/** The whole C2 frame on the fixtures: what waits on them first, the timeline, the steps, updates and links. */
async function FixtureProject({ project, today }: { project: string; today?: string }) {
  const found = clientProject(project, today);
  if (!found) notFound();
  const { row, overview, client } = found;
  // keep a development date pin on every link, so the sub-pages show the same day
  const to = (path: string) => `/c/${row.id}/${path}${today ? `?today=${today}` : ""}`;
  const money = overview.money;
  const due = money?.invoices.filter((i) => isUnpaid(i.state)).length ?? 0;
  const monthly = money?.maintenance?.lines.reduce((sum, l) => sum + l.monthlyPaise, 0) ?? 0;
  const change = client.changes[0];

  return (
    <main className="pf-c-page">
      <PortalHeader initials={client.viewer.initials} name={client.viewer.name} />

      <div className="pf-c-intro">
        <p className="pf-c-client pf-c-client-icon">
          <ProjectIcon src={row.favicon} size="sm" />
          {row.name}
        </p>
        <h1 className="pf-c-title">{overview.headline}</h1>
        {overview.statusLine && (
          <p className="pf-c-status">
            <StatusGlyph state="active" />
            {overview.statusLine}
          </p>
        )}
      </div>

      {client.waiting.length > 0 && (
        <section className="pf-c-section pf-c-first" aria-label="Waiting on you">
          <h2 className="pf-c-h">
            Waiting on you <span>{client.waiting.length}</span>
          </h2>
          <div className="pf-c-cards">
            {client.waiting.map((w) => (
              <WaitingCard
                key={w.id}
                tone="client"
                glyph={w.glyph}
                title={w.title}
                body={w.body}
                action={
                  "href" in w.action ? (
                    <PortalAction label={w.action.label} primary={w.action.primary} href={to(w.action.href)} external={w.action.external} />
                  ) : (
                    <PortalAction label={w.action.label} primary={w.action.primary} upload={w.action.upload} />
                  )
                }
              />
            ))}
          </div>
        </section>
      )}

      {overview.phases.length > 0 && (
        <section className="pf-c-section" aria-label="Timeline">
          <h2 className="pf-c-h">Timeline</h2>
          <div className="pf-c-phases">
            {overview.phases.map((p) => (
              <PhaseRow key={p.name} phase={p} />
            ))}
          </div>
        </section>
      )}

      <Steps entries={overview.lifecycle} facts={client.steps} />

      {client.updates.length > 0 && (
        <section className="pf-c-section" aria-label="Updates">
          <h2 className="pf-c-h">Updates</h2>
          <div className="pf-c-updates">
            {client.updates.map((u) => (
              <UpdateCard key={u.whenIso + u.body} initials={u.initials} author={u.author} date={shortDate(u.whenIso)} title={u.title} body={u.body} />
            ))}
          </div>
        </section>
      )}

      <nav className="pf-c-links" aria-label="More about this project">
        <LinkRow href={to("proposal")} icon="file" label="Proposal" meta={overview.proposal} />
        {change && <LinkRow href={to(`changes/${change.id}`)} icon="decision" label="Changes" meta={`${client.changes.length} needs your answer`} />}
        {money && <LinkRow href={to("invoices")} icon="invoice" label="Invoices" meta={due ? `${due} due` : "All paid"} />}
        {money?.maintenance && monthly > 0 && (
          <LinkRow href={to("costs")} icon="calendar" label="Monthly costs" meta={`${formatRupees(monthly)} a month from ${shortDate(money.maintenance.startsIso)}`} />
        )}
      </nav>

      <p className="pf-c-foot">Reply to any of our emails and it reaches the whole crew.</p>
    </main>
  );
}
