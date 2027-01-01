import { notFound, redirect } from "next/navigation";
import { SubHeader } from "@/components/platform/portal/parts";
import { PropRow } from "@/components/platform/primitives";
import { monthlyTotal } from "@/lib/costs/costs";
import { clientProject } from "@/lib/platform/fixtures/portal";
import { formatRupees, shortDate } from "@/lib/platform/format";
import { deskOpen } from "@/lib/server/desk";
import { portalFixtures } from "@/lib/platform/gate";
import { openProject } from "@/lib/server/portal";

type Props = { params: Promise<{ project: string }>; searchParams: Promise<{ today?: string }> };

export const metadata = { title: "Monthly costs" };

/**
 * The client's Monthly costs page (C6): what running the project costs each month, line by line. On Postgres it is what the
 * crew has typed on the Money tab, and not found until there is a line; the fixtures (development) are the frame as drawn.
 */
export default async function Costs({ params, searchParams }: Props) {
  const [{ project: id }, { today }] = await Promise.all([params, searchParams]);
  if (deskOpen()) redirect(`/c/${id}/money`);
  if (portalFixtures(today)) return <FixtureCosts project={id} today={today} />;
  const { project: p } = await openProject(id, "/costs");
  const { lines, launchedIso, emailed } = p.costs;
  if (lines.length === 0) notFound();
  const from = launchedIso === null ? "From the day it goes live." : `${launchedIso > p.todayIso ? "From launch on" : "Live since"} ${shortDate(launchedIso)}.`;
  return (
    <main className="pf-c-page">
      <SubHeader back={p.work?.title || p.name} href={`/c/${p.id}`} client={p.clientName} title="Monthly costs" />
      <List lines={lines.map((l) => ({ name: l.label, what: l.note, monthlyPaise: l.monthlyPaise, key: l.id }))} about={`${from}${emailed ? " We email this list on the 1st of each month." : ""}`} />
    </main>
  );
}

function List({ lines, about, tax = "" }: { lines: { key: string | number; name: string; what: string; monthlyPaise: number }[]; about: string; tax?: string }) {
  return (
    <>
      <p className="pf-c-big">
        {formatRupees(monthlyTotal(lines))} <span>a month{tax}</span>
      </p>
      <p className="pf-c-text pf-c-dim">{about}</p>
      <div className="pf-c-figs pf-money-figs">
        {lines.map((l) => (
          <PropRow key={l.key} label={l.name}>
            <span className="mono">{formatRupees(l.monthlyPaise)}</span>
            <span className="dim">{l.what}</span>
          </PropRow>
        ))}
      </div>
    </>
  );
}

function FixtureCosts({ project, today }: { project: string; today?: string }) {
  const found = clientProject(project, today);
  const maintenance = found?.overview.money?.maintenance;
  if (!found || !maintenance) notFound();
  const { row, overview } = found;
  return (
    <main className="pf-c-page">
      <SubHeader back={overview.headline} href={`/c/${row.id}${today ? `?today=${today}` : ""}`} client={row.name} title="Monthly costs" />
      <List lines={maintenance.lines.map((l) => ({ ...l, key: l.name }))} tax={maintenance.taxPaise ? ", plus GST" : ""} about={`From launch on ${shortDate(maintenance.startsIso)}. We email this list on the 1st of each month.`} />
    </main>
  );
}
