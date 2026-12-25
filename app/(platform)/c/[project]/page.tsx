import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/platform/button";
import { PortalAction } from "@/components/platform/portal/actions";
import { LinkRow, PortalHeader, UpdateCard } from "@/components/platform/portal/parts";
import { Thread } from "@/components/platform/portal/proposal/moment";
import { ProjectIcon } from "@/components/platform/primitives";
import { LifecycleStep, PhaseRow, WaitingCard } from "@/components/platform/project";
import { StatusGlyph, type GlyphState } from "@/components/platform/status-glyph";
import type { Viewer } from "@/lib/auth/server";
import type { PortalProject } from "@/lib/db/portal";
import { clientLabel, payLine, stateGlyph } from "@/lib/invoices/list";
import type { InvoiceRecord } from "@/lib/invoices/record";
import { isUnpaid } from "@/lib/invoices/status";
import { clientProject } from "@/lib/platform/fixtures/portal";
import { firstName, formatRupees, shortDate } from "@/lib/platform/format";
import { portalFixtures } from "@/lib/platform/gate";
import { lifecycleFromStep, lifecyclePosition, lifecycleSteps, type LifecycleEntry } from "@/lib/platform/lifecycle";
import { rangeLabel, span, total } from "@/lib/proposals/content";
import { initials } from "@/lib/requests/save";
import { clientBooks } from "@/lib/server/invoices";
import { openProject, peekProject } from "@/lib/server/portal";

type Props = { params: Promise<{ project: string }>; searchParams: Promise<{ today?: string }> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ project }, { today }] = await Promise.all([params, searchParams]);
  if (portalFixtures(today)) return { title: clientProject(project, today)?.overview.headline ?? "Your project" };
  return { title: (await peekProject(project))?.name ?? "Your project" };
}

/**
 * The client's Project page (C2). On Postgres it is the project as far as it is stored: where it stands, the
 * proposal, what they and the crew wrote, and the nine steps; only a project shared with this client opens
 * (lib/db/portal.ts), and the crew sees any project as its client would. On the fixtures (development) it is the
 * whole Doop frame.
 */
export default async function Project({ params, searchParams }: Props) {
  const [{ project }, { today }] = await Promise.all([params, searchParams]);
  if (portalFixtures(today)) return <FixtureProject project={project} today={today} />;
  const { project: found, viewer } = await openProject(project);
  const books = await clientBooks(found.id);
  return <LiveProject project={found} viewer={viewer} invoices={books?.invoices ?? []} />;
}

/** Where a stored project stands, in the client's words, with its glyph. */
function standing(p: PortalProject): { glyph: GlyphState; line: string } {
  if (p.step === "closed") return { glyph: "closed", line: "Closed" };
  if (p.step === "paused") return { glyph: "paused", line: "Paused" };
  const who = p.ownerName ? firstName(p.ownerName) : null;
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
  const links = Boolean(proposal && !move) || invoices.length > 0;
  return (
    <main className="pf-c-page">
      <PortalHeader initials={viewer.initials} name={viewer.name} />
      <div className="pf-c-intro">
        <h1 className="pf-c-title">{p.name}</h1>
        <p className="pf-c-status">
          <StatusGlyph state={status.glyph} />
          {status.line}
        </p>
      </div>

      {(move || unpaid.length > 0) && (
        <section className="pf-c-section pf-c-first" aria-label="Waiting on you">
          <h2 className="pf-c-h">Waiting on you</h2>
          <div className="pf-c-cards">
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
          </div>
        </section>
      )}
      {links && (
        <nav className="pf-c-links" aria-label="More about this project">
          {proposal && !move && <LinkRow href={href} icon="file" label="Proposal" meta={proposal.signed ? `Signed ${shortDate(proposal.signed.dayIso)}` : `Version ${proposal.latest.version}`} />}
          {invoices.length > 0 && <LinkRow href={`/c/${p.id}/invoices`} icon="invoice" label="Invoices" meta={unpaid.length ? `${unpaid.length} due` : "All paid"} />}
        </nav>
      )}

      {p.requests.length > 0 && (
        <section className={proposal || invoices.length ? "pf-c-section" : "pf-c-section pf-c-first"} aria-label="Your request">
          <h2 className="pf-c-h">Your request</h2>
          <div className="pf-c-updates">
            {p.requests.map((r) => (
              <UpdateCard key={r.atIso + r.details} initials={initials(r.name)} author={r.name} date={shortDate(r.atIso)} body={r.details} />
            ))}
          </div>
        </section>
      )}

      {p.said.length > 0 && (
        <section className="pf-c-section" aria-label="Messages">
          <h2 className="pf-c-h">Messages</h2>
          <Thread said={p.said} viewer={viewer} nowIso={new Date().toISOString()} />
        </section>
      )}

      <Steps entries={lifecycleFromStep(p, "client")} />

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
