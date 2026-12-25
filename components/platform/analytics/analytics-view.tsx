"use client";

import "./analytics.css";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Choice } from "@/components/platform/choice";
import { Icon } from "@/components/platform/icon";
import { StateNotice } from "@/components/platform/primitives";
import { bySource, byTime, daysLabel, inPeriod, moneyOf, monthName, monthsOf, owing, paidByMonth, share, stepName, steps, tally, waitsOf, yearsWith, type Bar, type Deal, type Line, type Period, type Tally, type Wait } from "@/lib/analytics/numbers";
import { yearLabel, yearOf } from "@/lib/invoices/number";
import type { InvoiceRecord } from "@/lib/invoices/record";
import { formatRupees } from "@/lib/platform/format";

const href = (p: Period, thisYear: number) => {
  const q = new URLSearchParams({ ...(p.year === null ? { year: "all" } : p.year !== thisYear && { year: String(p.year) }), ...(p.month && { month: p.month }) }).toString();
  return `/admin/analytics${q && `?${q}`}`;
};

/**
 * A15 Analytics: the requests that came in during a year or a month, and what each has become since. Only what our own
 * database knows. What clients still owe is as of now, whatever period is shown.
 */
export function AnalyticsView({ deals, invoices, todayIso, period }: { deals: Deal[]; invoices: InvoiceRecord[]; todayIso: string; period: Period }) {
  const router = useRouter();
  const thisYear = yearOf(todayIso);
  const { year, month } = period;
  const v = useMemo(() => {
    const money = moneyOf(invoices);
    const mine = deals.filter((d) => inPeriod(d.askedIso, { year, month }));
    return {
      years: yearsWith([...deals.map((d) => d.askedIso), ...invoices.flatMap((i) => i.payments.map((p) => p.onIso))], todayIso),
      total: tally(mine, money),
      sources: bySource(mine, money),
      times: byTime(deals.filter((d) => inPeriod(d.askedIso, { year, month: null })), money, year),
      paid: paidByMonth(invoices, year, todayIso),
      waits: waitsOf(mine),
      owed: owing(invoices),
    };
  }, [deals, invoices, todayIso, year, month]);
  const go = (p: Period) => router.push(href(p, thisYear), { scroll: false });
  const months = year === null ? [] : monthsOf(year).filter((m) => m <= todayIso.slice(0, 7));
  const when = month && year !== null ? `${monthName(month)} ${month.slice(0, 4)}` : year === null ? "any year" : yearLabel(year);

  return (
    <section className="pf-page" aria-label="Analytics">
      <header className="pf-head">
        <h1>Analytics</h1>
        <span className="pf-grow" />
        {months.length > 1 && (
          <Choice name="Month" closeOnPick value={month ?? "all"} label={month ? monthName(month) : "Every month"} options={[{ value: "all", label: "Every month" }, ...[...months].reverse().map((m) => ({ value: m, label: monthName(m) }))]} onChange={(m) => go({ year, month: m === "all" ? null : m })} />
        )}
        <Choice name="Financial year" closeOnPick value={year === null ? "all" : String(year)} label={year === null ? "Every year" : yearLabel(year)} options={[...v.years.map((y) => ({ value: String(y), label: yearLabel(y) })), { value: "all", label: "Every year" }]} onChange={(y) => go({ year: y === "all" ? null : Number(y), month: null })} />
      </header>

      <div className="pf-scroll pf-stats">
        {deals.length === 0 ? (
          <div className="pf-notice">
            <StateNotice lead={<Icon name="analytics" />} title="No requests yet" body="Once people write in, this shows where they came from and what each request became." />
          </div>
        ) : (
          <>
            <dl className="pf-figs">
              <Figure label={v.total.requests === 1 ? "Request" : "Requests"} value={String(v.total.requests)} />
              <Figure label="Signed" value={formatRupees(v.total.signed.paise)} />
              <Figure label="Invoiced" value={formatRupees(v.total.invoiced.paise)} />
              <Figure label="Paid" value={formatRupees(v.total.paid.paise)} />
            </dl>

            {v.total.requests === 0 ? (
              <p className="pf-empty">{`No requests came in during ${when}.`}</p>
            ) : (
              <div className="pf-stats-pair">
                <section>
                  <h2>What they became</h2>
                  <Funnel total={v.total} />
                </section>
                <section>
                  <h2>How long it took</h2>
                  <dl className="pf-waits">
                    <WaitFigure label="Request to proposal" wait={v.waits.proposal} none="No proposal sent yet" />
                    <WaitFigure label="Request to signature" wait={v.waits.signed} none="Nothing signed yet" />
                  </dl>
                </section>
              </div>
            )}

            {v.sources.length > 0 && <Lines title="By source" lines={v.sources} total={v.total} />}
            {v.times.length > 0 && <Lines title={year === null ? "By year" : "By month"} lines={v.times} chosen={month} to={(key) => href(year === null ? { year: Number(key), month: null } : { year, month: key === month ? null : key }, thisYear)} />}

            <div className="pf-stats-pair">
              <section>
                <h2>{year === null ? "Money in, by year" : `Money in, ${yearLabel(year)}`}</h2>
                <MoneyIn key={`${year}`} bars={v.paid} chosen={month} />
              </section>
              <section>
                <h2>Owed to us now</h2>
                <Owed owed={v.owed} />
              </section>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

const Figure = ({ label, value }: { label: string; value: string }) => (
  <div>
    <dt>{label}</dt>
    <dd>{value}</dd>
  </div>
);

/** Every request, and how many got to each step. Grey, with the ones that paid in heat. */
function Funnel({ total }: { total: Tally }) {
  const rows = [{ key: "requests", name: "Requests", count: total.requests, note: "" }, ...steps.map((s) => ({ key: s, name: stepName[s], count: total[s].count, note: share(total[s].count, total.requests) }))];
  return (
    <ul className="pf-funnel">
      {rows.map((r) => (
        <li key={r.key}>
          <span className="name">{r.name}</span>
          <span className="track">
            <i data-heat={r.key === "paid" ? "" : undefined} style={{ width: `${(Math.min(r.count, total.requests) / total.requests) * 100}%` }} />
            <span className="n">
              <b>{r.count}</b> {r.note}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function WaitFigure({ label, wait, none }: { label: string; wait: Wait | null; none: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {wait ? (
          <>
            <b>{daysLabel(wait.median)}</b>
            <span>{wait.count === 1 ? "The only one so far" : `The middle of ${wait.count}. Quickest ${daysLabel(wait.quickest).toLowerCase()}, slowest ${daysLabel(wait.slowest).toLowerCase()}`}</span>
          </>
        ) : (
          <span>{none}</span>
        )}
      </dd>
    </div>
  );
}

/** A line for each source or month: how many got to each step, and the money there. */
function Lines({ title, lines, total, chosen, to }: { title: string; lines: Line[]; total?: Tally; chosen?: string | null; to?: (key: string) => string }) {
  const cells = (t: Tally) => (
    <>
      <td data-label="Requests">
        <b>{t.requests}</b>
      </td>
      {steps.map((s) => (
        <td key={s} data-label={stepName[s]} data-none={t[s].count === 0 ? "" : undefined}>
          <b>{t[s].count}</b>
          <span>{t[s].paise > 0 ? formatRupees(t[s].paise) : ""}</span>
        </td>
      ))}
    </>
  );
  return (
    <section className="pf-lines">
      <h2>{title}</h2>
      <table>
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">{title}</span>
            </th>
            <th scope="col">Requests</th>
            {steps.map((s) => (
              <th key={s} scope="col">
                {stepName[s]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.key} data-chosen={chosen === l.key ? "" : undefined}>
              <th scope="row">
                {to ? (
                  <Link href={to(l.key)} scroll={false} aria-current={chosen === l.key ? "true" : undefined}>
                    {l.label}
                  </Link>
                ) : (
                  l.label
                )}
              </th>
              {cells(l.tally)}
            </tr>
          ))}
          {total && lines.length > 1 && (
            <tr className="all">
              <th scope="row">All sources</th>
              {cells(total)}
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}

/** What reached us, by the day it did. One bar is in heat: the month chosen or pointed at, or the best one. */
function MoneyIn({ bars, chosen }: { bars: Bar[]; chosen: string | null }) {
  const [at, setAt] = useState<string | null>(null);
  const best = bars.reduce<Bar | undefined>((a, b) => (b.paise > (a?.paise ?? 0) ? b : a), undefined);
  if (!best) return <p className="dim">Nothing yet.</p>;
  const focus = bars.find((b) => b.key === (at ?? chosen)) ?? best;
  return (
    <div className="pf-in" role="img" aria-label={bars.filter((b) => b.paise > 0).map((b) => `${b.label} ${formatRupees(b.paise)}`).join(", ")} onPointerLeave={() => setAt(null)}>
      {bars.map((b) => (
        <div key={b.key} data-focus={b === focus ? "" : undefined} onPointerEnter={() => setAt(b.key)} onPointerDown={() => setAt(b.key)}>
          <span className="slot">
            {b === focus && <span className="v">{formatRupees(b.paise)}</span>}
            <i style={{ height: b.paise > 0 ? `max(3px, ${(b.paise / best.paise) * 100}%)` : "1px" }} />
          </span>
          <span className="m">{b.label}</span>
        </div>
      ))}
    </div>
  );
}

const SHOWN = 6;
function Owed({ owed }: { owed: ReturnType<typeof owing> }) {
  if (owed.length === 0) return <p className="dim">Nobody owes us anything.</p>;
  const sum = (f: (o: (typeof owed)[number]) => number) => owed.reduce((n, o) => n + f(o), 0);
  const overdue = sum((o) => o.overduePaise);
  return (
    <>
      <p className="pf-owed-sum">
        <b>{formatRupees(sum((o) => o.owedPaise))}</b> {overdue > 0 ? `${formatRupees(overdue)} of it overdue` : "None of it overdue"}
      </p>
      <ul className="pf-owed">
        {owed.slice(0, SHOWN).map((o) => (
          <li key={o.clientId}>
            <Link href={`/admin/clients/${o.projectId}?tab=money`}>{o.clientName}</Link>
            <span className="dim">{o.overduePaise > 0 ? "Overdue" : ""}</span>
            <span className="amt">{formatRupees(o.owedPaise)}</span>
          </li>
        ))}
      </ul>
      {owed.length > SHOWN && (
        <Link className="pf-quiet-link" href="/admin/invoices?view=unpaid">
          {`${owed.length - SHOWN} more`}
        </Link>
      )}
    </>
  );
}
