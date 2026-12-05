import { ButtonLink } from "@/components/platform/button";
import { MonthBars, SegmentGauge } from "@/components/platform/charts";
import { PropRow } from "@/components/platform/primitives";
import { StatusGlyph } from "@/components/platform/status-glyph";
import type { ClientOverview } from "@/lib/platform/client";
import { formatRupees, shortDate } from "@/lib/platform/format";
import { invoiceSlug, invoiceStatus, invoiceTotals, professionalTds, type Issuer } from "@/lib/platform/invoice";
import { moneySummary, withTax, type ClientMoney } from "@/lib/platform/money";

/** The tax the client's invoices carry, in words, and where it comes from. */
function taxLine(money: ClientMoney, issuer: Issuer): { word: string; why: string } {
  const { profile } = money;
  if (!issuer.gstin) return { word: "No GST", why: `${issuer.name} is not GST-registered` };
  if (profile.kind === "international") return issuer.lut ? { word: "None, export under LUT", why: `ARN ${issuer.lut.arn}` } : { word: "IGST 18%", why: "Refunded after export" };
  const state = profile.state ?? issuer.state;
  return state.code === issuer.state.code
    ? { word: "CGST 9% and SGST 9%", why: `Inside ${state.name}` }
    : { word: "IGST 18%", why: `${issuer.city} to ${state.name}` };
}

/**
 * The Money tab (A3): paid of the whole as a gauge beside the figures, the invoices with their PDFs, billing by
 * month, and the maintenance that is billed monthly once the project is live.
 */
export function MoneyView({ rowId, overview, issuer, todayIso }: { rowId: string; overview: ClientOverview; issuer: Issuer; todayIso: string }) {
  const money = overview.money;
  if (!money) return <p className="pf-none">Nothing invoiced yet.</p>;
  const s = moneySummary(money, issuer, todayIso);
  const tax = taxLine(money, issuer);
  const invoices = [...money.invoices].sort((a, b) => b.issuedIso.localeCompare(a.issuedIso));

  return (
    <>
      <section className="pf-money-top" aria-label="Paid">
        <SegmentGauge part={s.paidPaise} whole={s.totalPaise} label="paid" title={`${formatRupees(s.paidPaise)} paid of ${formatRupees(s.totalPaise)}`} />
        <div className="pf-money-figs">
          <PropRow label="Paid">
            <span className="mono">{formatRupees(s.paidPaise)}</span>
            <span className="dim">of {formatRupees(s.totalPaise)}</span>
          </PropRow>
          {s.tdsPaise > 0 && (
            <PropRow label="TDS held">
              <span className="mono">{formatRupees(s.tdsPaise)}</span>
              <span className="dim">
                {professionalTds}% of the fee, {overview.shortName} files it
              </span>
            </PropRow>
          )}
          {s.overduePaise > 0 && (
            <PropRow label="Overdue">
              <span className="mono">{formatRupees(s.overduePaise)}</span>
              <span className="dim">
                {s.overdueDays} {s.overdueDays === 1 ? "day" : "days"}
              </span>
            </PropRow>
          )}
          {money.toInvoice.map((t) => (
            <PropRow key={t.title} label="To invoice">
              <span className="mono">{formatRupees(withTax(t.amountPaise, money.profile, issuer, t.whenIso))}</span>
              <span className="dim">{t.when ? `${t.when}, ${shortDate(t.whenIso)}` : shortDate(t.whenIso)}</span>
            </PropRow>
          ))}
          <PropRow label="Tax">
            {tax.word}
            <span className="dim">{tax.why}</span>
          </PropRow>
        </div>
      </section>

      <section className="pf-client-section" aria-label="Invoices">
        <h3 className="pf-h">
          Invoices <span>{money.invoices.length + money.toInvoice.length}</span>
        </h3>
        <div className="pf-money-rows">
          {invoices.map((inv) => {
            const status = invoiceStatus(inv, todayIso);
            const { totalPaise } = invoiceTotals(inv, money.profile, issuer);
            return (
              <div key={inv.number} className="lr" data-pf="ListRow" data-state="rest">
                <span className="lrs" />
                <span className="lrl">
                  <StatusGlyph state={status} />
                </span>
                <span className="lrt">{inv.number}</span>
                <span className="lrsub">{inv.title}</span>
                <span className="lrsp" />
                <span className="lrr">
                  <span className="mono">{formatRupees(totalPaise)}</span>
                  <ButtonLink tone="ghost" href={`/admin/clients/${rowId}/invoices/${invoiceSlug(inv.number)}?today=${todayIso}`} target="_blank" aria-label={`${inv.number} as a PDF`}>
                    PDF
                  </ButtonLink>
                </span>
                <span className="lrm">{inv.paid ? `Paid ${shortDate(inv.paid.onIso)}` : `Due ${shortDate(inv.dueIso)}`}</span>
              </div>
            );
          })}
          {money.toInvoice.map((t) => (
            <div key={t.title} className="lr" data-pf="ListRow" data-state="rest">
              <span className="lrs" />
              <span className="lrl">
                <StatusGlyph state="draft" />
              </span>
              <span className="lrt">{t.title}</span>
              <span className="lrsub">Not issued, goes out {t.when ?? `on ${shortDate(t.whenIso)}`}</span>
              <span className="lrsp" />
              <span className="lrr">
                <span className="mono">{formatRupees(withTax(t.amountPaise, money.profile, issuer, t.whenIso))}</span>
                <span className="pf-nopdf" />
              </span>
              <span className="lrm">{shortDate(t.whenIso)}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="pf-client-section" aria-label="By month">
        <h3 className="pf-h">By month</h3>
        <MonthBars months={s.months} />
      </section>

      {money.maintenance && (
        <section className="pf-client-section" aria-label="Maintenance">
          <h3 className="pf-h">
            Maintenance{" "}
            <span>
              {formatRupees(s.maintenancePaise)} a month from {shortDate(money.maintenance.startsIso)}
              {issuer.gstin ? ", plus GST" : ""}
            </span>
          </h3>
          <div className="pf-maint pf-money-figs">
            {money.maintenance.lines.map((l) => (
              <PropRow key={l.name} label={l.name}>
                <span className="mono">{formatRupees(l.monthlyPaise)}</span>
                <span className="dim">{l.what}</span>
              </PropRow>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
