import { notFound } from "next/navigation";
import { SubHeader } from "@/components/platform/portal/parts";
import { PropRow } from "@/components/platform/primitives";
import { issuer } from "@/lib/platform/fixtures/invoices";
import { clientProject } from "@/lib/platform/fixtures/portal";
import { formatRupees, shortDate } from "@/lib/platform/format";

type Props = { params: Promise<{ project: string }>; searchParams: Promise<{ today?: string }> };

export const metadata = { title: "Monthly costs" };

/** The client's Monthly costs page (C6): what running the project costs each month, line by line. */
export default async function Costs({ params, searchParams }: Props) {
  const [{ project }, { today }] = await Promise.all([params, searchParams]);
  const found = clientProject(project, today);
  const maintenance = found?.overview.money?.maintenance;
  if (!found || !maintenance) notFound();
  const { row, overview } = found;
  const monthly = maintenance.lines.reduce((sum, l) => sum + l.monthlyPaise, 0);
  return (
    <main className="pf-c-page">
      <SubHeader back={overview.headline} href={`/c/${row.id}${today ? `?today=${today}` : ""}`} client={row.name} title="Monthly costs" />
      <p className="pf-c-big">
        {formatRupees(monthly)} <span>a month{issuer.gstin ? ", plus GST" : ""}</span>
      </p>
      <p className="pf-c-text pf-c-dim">From launch on {shortDate(maintenance.startsIso)}. We email this list on the 1st of each month.</p>
      <div className="pf-c-figs pf-money-figs">
        {maintenance.lines.map((l) => (
          <PropRow key={l.name} label={l.name}>
            <span className="mono">{formatRupees(l.monthlyPaise)}</span>
            <span className="dim">{l.what}</span>
          </PropRow>
        ))}
      </div>
    </main>
  );
}
