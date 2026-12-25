import Link from "next/link";
import type { ReactNode } from "react";
import { MonthBars, SegmentGauge } from "@/components/platform/charts";
import { PropRow } from "@/components/platform/primitives";
import { StatusGlyph } from "@/components/platform/status-glyph";
import { amountOf, dateOf, stateGlyph } from "@/lib/invoices/list";
import { nameOf } from "@/lib/invoices/record";
import type { ClientOverview } from "@/lib/platform/client";
import { formatRupees, shortDate } from "@/lib/platform/format";
import { moneySummary } from "@/lib/platform/money";

/**
 * The Money tab (A3): paid of the whole as a gauge beside the figures, the invoices, billing by month, and the
 * maintenance that is billed monthly once the project is live. `actions` is what the crew can do here, New invoice and
 * Who pays, and `costs` the monthly costs, both on Postgres.
 */
export function MoneyView({ overview, todayIso, actions, costs }: { overview: ClientOverview; todayIso: string; actions?: ReactNode; costs?: ReactNode }) {
  const money = overview.money;
  if (!money) {
    return (
      <>
        <p className="pf-none">Nothing invoiced yet.</p>
        {actions && <div className="pf-money-do">{actions}</div>}
        {costs}
      </>
    );
  }
  const s = moneySummary(money, todayIso);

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
              <span className="dim">{overview.shortName} files it</span>
            </PropRow>
          )}
          {s.owedPaise > s.overduePaise && (
            <PropRow label="Unpaid">
              <span className="mono">{formatRupees(s.owedPaise - s.overduePaise)}</span>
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
            <PropRow key={t.label} label="To invoice">
              <span className="mono">{formatRupees(t.amountPaise)}</span>
              <span className="dim">{t.whenIso ? `${t.label}, ${shortDate(t.whenIso)}` : t.label}</span>
            </PropRow>
          ))}
          <PropRow label="Tax">
            {money.tax.word}
            <span className="dim">{money.tax.why}</span>
          </PropRow>
        </div>
      </section>

      <section className="pf-client-section" aria-label="Invoices">
        <div className="pf-money-head">
          <h3 className="pf-h">
            Invoices <span>{money.invoices.length + money.toInvoice.length}</span>
          </h3>
          {actions}
        </div>
        <div className="pf-money-rows">
          {money.invoices.map((i) => (
            <Link key={i.id} href={`/admin/invoices/${i.id}`} className="lr pf-row-link" data-pf="ListRow" data-state="rest">
              <span className="lrs" />
              <span className="lrl">
                <StatusGlyph state={stateGlyph[i.state]} />
              </span>
              <span className="lrt">{nameOf(i)}</span>
              <span className="lrsub">{i.against ? `Credit note against ${i.against.number}` : i.title}</span>
              <span className="lrsp" />
              <span className="lrr">
                <span className="mono">{formatRupees(amountOf(i))}</span>
              </span>
              <span className="lrm">{dateOf(i)}</span>
            </Link>
          ))}
          {money.toInvoice.map((t) => (
            <div key={t.label} className="lr" data-pf="ListRow" data-state="rest">
              <span className="lrs" />
              <span className="lrl">
                <StatusGlyph state="draft" />
              </span>
              <span className="lrt">{t.title}</span>
              <span className="lrsub">Not invoiced{t.label === t.title ? "" : `, ${t.label}`}</span>
              <span className="lrsp" />
              <span className="lrr">
                <span className="mono">{formatRupees(t.amountPaise)}</span>
              </span>
              <span className="lrm">{t.whenIso ? shortDate(t.whenIso) : ""}</span>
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
              {money.maintenance.taxPaise ? ", plus GST" : ""}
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
      {costs}
    </>
  );
}
