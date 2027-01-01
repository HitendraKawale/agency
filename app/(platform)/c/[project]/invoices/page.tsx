import { notFound, redirect } from "next/navigation";
import { ButtonLink } from "@/components/platform/button";
import { SegmentGauge } from "@/components/platform/charts";
import { CopyRow, InvoiceAddress } from "@/components/platform/portal/actions";
import { LinkRow, SubHeader } from "@/components/platform/portal/parts";
import { PropRow } from "@/components/platform/primitives";
import { WaitingCard } from "@/components/platform/project";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { clientLabel, dateOf, payLine, stateGlyph } from "@/lib/invoices/list";
import { slugOf } from "@/lib/invoices/number";
import { isUnpaid } from "@/lib/invoices/status";
import { totalsOf } from "@/lib/invoices/totals";
import { formatRupees } from "@/lib/platform/format";
import { deskOpen } from "@/lib/server/desk";
import { portalFixtures } from "@/lib/platform/gate";
import { clientBooks } from "@/lib/server/invoices";
import { openProject } from "@/lib/server/portal";

type Props = { params: Promise<{ project: string }>; searchParams: Promise<{ today?: string }> };

export const metadata = { title: "Invoices" };

/**
 * The client's Invoices page (C5): how much is paid, what is due with the details a transfer needs, every invoice and
 * credit note as a PDF, and where they are sent. Only what has been issued to them: a draft doesn't show, and the payment
 * it bills is still to come.
 */
export default async function Invoices({ params, searchParams }: Props) {
  const [{ project: id }, { today }] = await Promise.all([params, searchParams]);
  if (deskOpen()) redirect(`/c/${id}/money`);
  const fixtures = portalFixtures(today);
  const viewer = fixtures ? null : (await openProject(id, "/invoices")).viewer;
  const books = await clientBooks(id, today);
  if (!books) notFound();
  const { invoices, toCome, project, billing } = books;
  const q = today && fixtures ? `?today=${today}` : "";
  const pdf = (number: string) => `/c/${id}/invoices/${slugOf(number)}${q}`;
  const totals = totalsOf(invoices, toCome);
  const unpaid = invoices.filter((i) => isUnpaid(i.state)).sort((a, b) => (a.dueIso ?? "").localeCompare(b.dueIso ?? ""));

  return (
    <main className="pf-c-page">
      <SubHeader back={project.name} href={`/c/${id}${q}`} client={project.clientName} title="Invoices" />

      {totals.totalPaise > 0 && (
        <div className="pf-c-gauge">
          <SegmentGauge part={totals.paidPaise} whole={totals.totalPaise} label="paid" title={`${formatRupees(totals.paidPaise)} paid of ${formatRupees(totals.totalPaise)}`} />
        </div>
      )}
      <div className="pf-c-figs pf-money-figs">
        {totals.totalPaise > 0 && (
          <PropRow label="Paid">
            <span className="mono">{formatRupees(totals.paidPaise)}</span>
            <span className="dim">of {formatRupees(totals.totalPaise)}</span>
          </PropRow>
        )}
        {toCome.map((b) => (
          <PropRow key={b.paymentId} label="To come">
            <span className="mono">{formatRupees(b.amountPaise)}</span>
            <span className="dim">{b.label}</span>
          </PropRow>
        ))}
      </div>

      {unpaid.length > 0 && (
        <section className="pf-c-section pf-c-sub" aria-label="Due now">
          <h2 className="pf-c-h">
            Due now <span>{unpaid.length}</span>
          </h2>
          <div className="pf-c-cards">
            {unpaid.map((i) => {
              const { payTo } = i.facts;
              const details = { Name: payTo.accountName, Account: payTo.account, IFSC: payTo.ifsc, UPI: payTo.upi, Reference: i.number ?? "" };
              return (
                <WaitingCard
                  key={i.id}
                  tone="client"
                  glyph={stateGlyph[i.state]}
                  title={clientLabel(i)}
                  body={`${payLine(i)} Pay by bank transfer${payTo.upi ? " or UPI" : ""}, with the invoice number as the reference.`}
                  action={
                    <div className="pf-c-pay">
                      <dl>{Object.entries(details).map(([label, value]) => value && <CopyRow key={label} label={label} value={value} />)}</dl>
                      <ButtonLink size="md" tone="primary" href={pdf(i.number ?? "")} target="_blank" prefetch={false}>
                        Open invoice
                      </ButtonLink>
                    </div>
                  }
                />
              );
            })}
          </div>
        </section>
      )}

      <section className="pf-c-section pf-c-sub" aria-label="All invoices">
        <h2 className="pf-c-h">
          All invoices {invoices.length > 0 && <span>{invoices.length}</span>}
        </h2>
        {invoices.length === 0 && <p className="pf-c-text">Nothing invoiced yet. We email each one to you, and it shows here too.</p>}
        <nav className="pf-c-list">
          {invoices.map((i) => (
            <LinkRow key={i.id} href={pdf(i.number ?? "")} external lead={<StatusGlyph state={stateGlyph[i.state]} />} label={clientLabel(i)} meta={isUnpaid(i.state) ? `Due ${dateOf(i)}` : i.kind === "invoice" && i.state === "credited" ? "Credited" : dateOf(i)} />
          ))}
        </nav>
      </section>

      <section className="pf-c-section pf-c-sub" aria-label="Where invoices go">
        <h2 className="pf-c-h">Where invoices go</h2>
        <InvoiceAddress projectId={id} email={billing.email} contactEmail={project.contactEmail} canChange={viewer?.kind === "client"} />
      </section>
    </main>
  );
}
