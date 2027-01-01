import { notFound, redirect } from "next/navigation";
import { EstimateView } from "@/components/platform/client/estimate-view";
import { SubHeader } from "@/components/platform/portal/parts";
import { ProposalMoment } from "@/components/platform/portal/proposal/moment";
import { PdfMenu } from "@/components/platform/pdf-menu";
import { ScopeView } from "@/components/platform/scope-view";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { contractFixture } from "@/lib/platform/fixtures/contract";
import { clientProject } from "@/lib/platform/fixtures/portal";
import { deskOpen } from "@/lib/server/desk";
import { portalFixtures } from "@/lib/platform/gate";
import { clientBooks } from "@/lib/server/invoices";
import { openProject } from "@/lib/server/portal";

type Props = { params: Promise<{ project: string }>; searchParams: Promise<{ today?: string }> };

export const metadata = { title: "Proposal" };

/**
 * The client's Proposal page. On Postgres it opens on whatever is next for them: the whole read, what changed, their
 * question, our answer, or what happens after signing. Not found until a version is sent. The fixtures
 * (development) keep the earlier C4 frame.
 */
export default async function Proposal({ params, searchParams }: Props) {
  const [{ project: id }, { today }] = await Promise.all([params, searchParams]);
  if (deskOpen()) redirect(`/c/${id}/contract`);
  if (portalFixtures(today)) return <FixtureProposal project={id} today={today} />;
  const { project, viewer } = await openProject(id, "/proposal");
  if (!project.proposal) notFound();
  // the first invoice they were sent, once they have signed
  const first = project.proposal.signed ? ((await clientBooks(id))?.invoices.findLast((i) => i.kind === "invoice" && i.paymentId !== null) ?? null) : null;
  return <ProposalMoment project={project} proposal={project.proposal} firstInvoice={first} viewer={viewer} nowIso={new Date().toISOString()} />;
}

/** The first C4 frame on the fixtures: what the project could earn them, then what they get. */
function FixtureProposal({ project, today }: { project: string; today?: string }) {
  const found = clientProject(project, today);
  if (!found) notFound();
  const { row, overview, todayIso } = found;
  const signed = contractFixture(row.id, todayIso)?.signed;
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
        {signed && (
          // the example contract is drawn by the crew's route: without a database there is nobody signed in as the client
          <div className="mt-4">
            <PdfMenu href={`/admin/projects/${row.id}/contract/pdf?version=${signed.version}`} size="md" align="start" />
          </div>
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
