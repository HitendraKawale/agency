import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ReadDock } from "@/components/platform/portal/proposal/moment";
import { ProposalPdfLink, SubHeader } from "@/components/platform/portal/parts";
import { ProposalRead } from "@/components/platform/proposal/read";
import { Signature } from "@/components/platform/proposal/signature";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { formatRupees, istDate, shortDate } from "@/lib/platform/format";
import { readingMinutes, type Content, type Plan } from "@/lib/proposals/content";
import { openProject } from "@/lib/server/portal";

type Props = { params: Promise<{ project: string }>; searchParams: Promise<{ version?: string; draft?: string }> };

export const metadata = { title: "Proposal" };

/**
 * A proposal from top to bottom (C4 reworked): the newest version, an older one with ?version=1, or the draft with
 * ?draft=1 for the crew, who are the only ones it is loaded for (lib/db/portal.ts).
 */
export default async function ReadProposal({ params, searchParams }: Props) {
  const [{ project: id }, query] = await Promise.all([params, searchParams]);
  const { project: p, viewer } = await openProject(id, "/proposal/read");

  if (query.draft && viewer.kind === "crew") {
    if (!p.draft) notFound();
    return (
      <Page content={p.draft.content} clientName={p.clientName} back="Back to the draft" href={`/admin/clients/${p.id}?tab=proposal`} status={`Version ${p.draft.version}, a draft only the crew can see`} glyph="draft" />
    );
  }

  const { proposal } = p;
  const shown = query.version ? proposal?.versions.find((v) => String(v.version) === query.version) : proposal?.latest;
  if (!proposal || !shown) notFound();
  const { signed, latest } = proposal;
  const isSigned = signed?.version === shown.version;
  const replaced = shown.version !== latest.version;
  const sent = shortDate(istDate(new Date(shown.sentAtIso)));
  const minutes = readingMinutes(shown.content);
  return (
    <Page
      content={shown.content}
      clientName={p.clientName}
      back="Proposal"
      href={`/c/${p.id}/proposal`}
      glyph={isSigned ? "accepted" : replaced ? "closed" : "proposal"}
      status={
        isSigned
          ? `Accepted ${shortDate(signed.dayIso)}`
          : replaced
            ? `Version ${shown.version}, sent ${sent}. Version ${latest.version} replaces it`
            : `${proposal.versions.length > 1 ? `Version ${shown.version}, sent` : "Sent"} ${sent}, ${minutes} minute read`
      }
      agreed={isSigned ? signed.plan : undefined}
      pdf={<ProposalPdfLink projectId={p.id} version={shown.version} size="md" />}
      dock={!replaced && proposal.canAccept && <ReadDock project={p} proposal={proposal} viewer={viewer} nowIso="" />}
    >
      {isSigned && (
        <section className="pf-read-section">
          <h2 className="pf-c-h">Signed</h2>
          <p className="pf-read-text">
            {signed.signerName} for {signed.company}, {formatRupees(signed.pricePaise)}
            {signed.plan === "monthly" ? " a month" : ""}
            {signed.poNumber ? `. PO number ${signed.poNumber}` : ""}
          </p>
          <div className="pf-signed">
            <Signature path={signed.signature} label={`${signed.signerName}'s signature`} />
          </div>
        </section>
      )}
    </Page>
  );
}

function Page({ content, clientName, back, href, glyph, status, agreed, pdf, dock, children }: { content: Content; agreed?: Plan; pdf?: ReactNode; clientName: string; back: string; href: string; glyph: "draft" | "accepted" | "closed" | "proposal"; status: string; dock?: ReactNode; children?: ReactNode }) {
  return (
    <main className="pf-c-page pf-moment">
      <div className="pf-moment-read">
        <SubHeader back={back} href={href} client={clientName} title={content.title || "Untitled"}>
          <div className="pf-read-top">
            <p className="pf-c-status">
              <StatusGlyph state={glyph} />
              {status}
            </p>
            {pdf}
          </div>
        </SubHeader>
        <ProposalRead content={content} agreed={agreed} />
        {children}
      </div>
      {dock}
    </main>
  );
}
