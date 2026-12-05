import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PortalAction } from "@/components/platform/portal/actions";
import { LinkRow, PortalHeader, UpdateCard } from "@/components/platform/portal/parts";
import { ProjectIcon } from "@/components/platform/primitives";
import { LifecycleStep, PhaseRow, WaitingCard } from "@/components/platform/project";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { clientProject } from "@/lib/platform/fixtures/portal";
import { formatRupees, shortDate } from "@/lib/platform/format";
import { lifecyclePosition, lifecycleSteps } from "@/lib/platform/lifecycle";

type Props = { params: Promise<{ project: string }>; searchParams: Promise<{ today?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { project } = await params;
  return { title: clientProject(project, undefined)?.overview.headline ?? "Your project" };
}

/**
 * The client's Project page (C2): what waits on them first, then the timeline, the nine steps, the updates, and
 * the rows that open the proposal, a priced change, the invoices and the monthly costs.
 */
export default async function Project({ params, searchParams }: Props) {
  const [{ project }, { today }] = await Promise.all([params, searchParams]);
  const found = clientProject(project, today);
  if (!found) notFound();
  const { row, overview, client } = found;
  // keep a development date pin on every link, so the sub-pages show the same day
  const to = (path: string) => `/c/${row.id}/${path}${today ? `?today=${today}` : ""}`;
  const money = overview.money;
  const due = money?.invoices.filter((i) => !i.paid).length ?? 0;
  const monthly = money?.maintenance?.lines.reduce((sum, l) => sum + l.monthlyPaise, 0) ?? 0;
  const position = lifecyclePosition(overview.lifecycle);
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
          {overview.lifecycle.map((e, i) => (
            <LifecycleStep key={e.id} entry={e} number={i + 1} tone="client" fact={client.steps[e.id]} />
          ))}
        </ol>
      </section>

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
