import { notFound } from "next/navigation";
import { SegmentGauge } from "@/components/platform/charts";
import { InvoiceAddress, PortalAction } from "@/components/platform/portal/actions";
import { LinkRow, SubHeader } from "@/components/platform/portal/parts";
import { PropRow } from "@/components/platform/primitives";
import { WaitingCard } from "@/components/platform/project";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { issuer } from "@/lib/platform/fixtures/invoices";
import { clientProject } from "@/lib/platform/fixtures/portal";
import { formatRupees, shortDate } from "@/lib/platform/format";
import { invoiceSlug, invoiceStatus, invoiceTotals, professionalTds } from "@/lib/platform/invoice";
import { moneySummary, withTax } from "@/lib/platform/money";

type Props = { params: Promise<{ project: string }>; searchParams: Promise<{ today?: string }> };

export const metadata = { title: "Invoices" };

/**
 * The client's Invoices page (C5): how much is paid, the invoice that is due with its Pay button (which opens the
 * PDF with the bank and UPI details), every invoice as a PDF, and where invoices are sent.
 */
export default async function Invoices({ params, searchParams }: Props) {
  const [{ project }, { today }] = await Promise.all([params, searchParams]);
  const found = clientProject(project, today);
  if (!found?.overview.money) notFound();
  const { row, overview, todayIso } = found;
  const money = found.overview.money;
  const q = today ? `?today=${today}` : "";
  const pdf = (number: string) => `/c/${row.id}/invoices/${invoiceSlug(number)}${q}`;
  const s = moneySummary(money, issuer, todayIso);
  const unpaid = money.invoices.filter((i) => !i.paid);
  const all = [...money.invoices].sort((a, b) => b.issuedIso.localeCompare(a.issuedIso));
  const next = money.toInvoice[0];

  return (
    <main className="pf-c-page">
      <SubHeader back={overview.headline} href={`/c/${row.id}${q}`} client={row.name} title="Invoices" />

      <div className="pf-c-gauge">
        <SegmentGauge part={s.paidPaise} whole={s.totalPaise} label="paid" title={`${formatRupees(s.paidPaise)} paid of ${formatRupees(s.totalPaise)}`} />
      </div>
      <div className="pf-c-figs pf-money-figs">
        <PropRow label="Paid">
          <span className="mono">{formatRupees(s.paidPaise)}</span>
          <span className="dim">of {formatRupees(s.totalPaise)}</span>
        </PropRow>
        {next && (
          <PropRow label="To come">
            <span className="mono">{formatRupees(withTax(next.amountPaise, money.profile, issuer, next.whenIso))}</span>
            <span className="dim">
              {/* the client's word for go-live is launch */}
              {next.when ? `${next.when.replace("go-live", "launch")}, ` : ""}
              {shortDate(next.whenIso)}
            </span>
          </PropRow>
        )}
      </div>

      {unpaid.length > 0 && (
        <section className="pf-c-section pf-c-sub" aria-label="Due now">
          <h2 className="pf-c-h">
            Due now <span>{unpaid.length}</span>
          </h2>
          <div className="pf-c-cards">
            {unpaid.map((inv) => {
              const t = invoiceTotals(inv, money.profile, issuer);
              const overdue = invoiceStatus(inv, todayIso) === "overdue";
              const tds = t.tds ? ` If you deduct TDS, it is ${formatRupees(t.tds.paise)}, ${professionalTds}% of the fee before GST.` : "";
              return (
                <WaitingCard
                  key={inv.number}
                  tone="client"
                  glyph={overdue ? "overdue" : "issued"}
                  title={inv.phase ? `Invoice for phase ${inv.phase}` : `Invoice for ${inv.title}`}
                  body={`${formatRupees(t.totalPaise)} including GST. ${overdue ? "It was due on" : "It is due on"} ${shortDate(inv.dueIso)}.${tds}`}
                  action={<PortalAction label={`Pay ${formatRupees(t.totalPaise)}`} primary href={pdf(inv.number)} external />}
                />
              );
            })}
          </div>
        </section>
      )}

      <section className="pf-c-section pf-c-sub" aria-label="All invoices">
        <h2 className="pf-c-h">
          All invoices <span>{all.length}</span>
        </h2>
        <nav className="pf-c-list">
          {all.map((inv) => {
            const status = invoiceStatus(inv, todayIso);
            return (
              <LinkRow
                key={inv.number}
                href={pdf(inv.number)}
                external
                lead={<StatusGlyph state={status} />}
                label={inv.phase ? `Phase ${inv.phase}, ${inv.title}` : inv.title}
                meta={inv.paid ? `Paid ${shortDate(inv.paid.onIso)}` : `Due ${shortDate(inv.dueIso)}`}
              />
            );
          })}
        </nav>
      </section>

      {money.profile.email && (
        <section className="pf-c-section pf-c-sub" aria-label="Where invoices go">
          <h2 className="pf-c-h">Where invoices go</h2>
          <InvoiceAddress email={money.profile.email} bounced={Boolean(money.profile.emailBounced)} />
        </section>
      )}
    </main>
  );
}
