import { notFound } from "next/navigation";
import { EstimateView } from "@/components/platform/client/estimate-view";
import { SubHeader } from "@/components/platform/portal/parts";
import { ScopeView } from "@/components/platform/scope-view";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { clientProject } from "@/lib/platform/fixtures/portal";

type Props = { params: Promise<{ project: string }>; searchParams: Promise<{ today?: string }> };

export const metadata = { title: "Proposal" };

/** The client's Proposal page (C4): what the project could earn them, then what they get. */
export default async function Proposal({ params, searchParams }: Props) {
  const [{ project }, { today }] = await Promise.all([params, searchParams]);
  const found = clientProject(project, today);
  if (!found) notFound();
  const { row, overview } = found;
  const monthly = overview.money?.maintenance?.lines.reduce((sum, l) => sum + l.monthlyPaise, 0) ?? 0;
  return (
    <main className="pf-c-page">
      <SubHeader back={overview.headline} href={`/c/${row.id}${today ? `?today=${today}` : ""}`} client={row.name} title="Proposal">
        {overview.proposal && (
          <p className="pf-c-status">
            <StatusGlyph state="accepted" />
            {overview.proposal}
          </p>
        )}
      </SubHeader>
      {overview.estimate && row.valuePaise !== null && (
        <div className="pf-c-section pf-c-first">
          <EstimateView tone="client" inputs={overview.estimate} shortName={overview.shortName} pricePaise={row.valuePaise} maintenancePaise={monthly} />
        </div>
      )}
      <div className="pf-c-section pf-c-scope">
        {/* the client opens on their first service; the rest open on a tap */}
        <ScopeView overview={overview} tone="client" spaced={false} initiallyOpen={overview.scope.services.slice(0, 1).map((s) => s.id)} />
      </div>
    </main>
  );
}
