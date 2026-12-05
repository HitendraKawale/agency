"use client";

import { useState } from "react";
import { Field, PropRow } from "@/components/platform/primitives";
import { estimate, type EstimateInputs } from "@/lib/platform/estimate";
import { formatRupees } from "@/lib/platform/format";

const plain = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
/** a rate keeps one decimal, so 3% reads 3.0 beside 2.1 */
const rate = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 1, maximumFractionDigits: 2 });
const read = (s: string) => (s.trim() === "" ? Number.NaN : Number(s.replaceAll(",", "")));

/**
 * "What it could earn" (Proposal tab): the client's numbers in, the extra bookings, revenue and profit out, and
 * the months that profit takes to pay for the build. Each figure shows its working. Edits stay on this page
 * until the database exists (M1).
 */
export function EstimateView({
  inputs,
  shortName,
  pricePaise,
  maintenancePaise,
  tone = "crew",
}: {
  inputs: EstimateInputs;
  shortName: string;
  pricePaise: number;
  maintenancePaise: number;
  /** client: the C4 Proposal page, in their words, on a phone */
  tone?: "crew" | "client";
}) {
  const client = tone === "client";
  const [v, setV] = useState({
    visitors: plain(inputs.visitorsPerMonth),
    rate: rate(inputs.ratePct),
    after: rate(inputs.rateAfterPct),
    order: plain(inputs.orderPaise / 100),
    margin: plain(inputs.marginPct),
  });
  const set = (key: keyof typeof v) => (value: string) => setV((prev) => ({ ...prev, [key]: value }));
  const n = { visitors: read(v.visitors), rate: read(v.rate), after: read(v.after), order: read(v.order), margin: read(v.margin) };
  const complete = Object.values(n).every(Number.isFinite);
  const e = complete
    ? estimate({ visitorsPerMonth: n.visitors, ratePct: n.rate, rateAfterPct: n.after, orderPaise: Math.round(n.order * 100), marginPct: n.margin }, pricePaise, maintenancePaise)
    : null;

  return (
    <section aria-label="What it could earn">
      {client ? (
        <h2 className="pf-c-h">What it could earn you</h2>
      ) : (
        <h3 className="pf-h">
          What it could earn <span>from {shortName}&apos;s numbers</span>
        </h3>
      )}
      <div className="pf-est" data-tone={tone}>
        <div className="pf-est-fields">
          <div className="pf-est-wide">
            <Field tone={tone} label="Visitors a month" unit="visits" value={v.visitors} onChange={set("visitors")} inputMode="numeric" />
          </div>
          <Field tone={tone} label="Book now" unit="%" value={v.rate} onChange={set("rate")} />
          <Field tone={tone} label="Book after launch" unit="%" value={v.after} onChange={set("after")} />
          <Field tone={tone} label="Average booking" unit="₹" value={v.order} onChange={set("order")} />
          <Field tone={tone} label="Gross margin" unit="%" value={v.margin} onChange={set("margin")} />
        </div>
        <div aria-live="polite">
          {!e ? (
            <p className="pf-est-fig-l">Fill in every number to see the estimate.</p>
          ) : (
            <>
              <p className="pf-est-fig">{e.paybackMonths === null ? "Never" : `${e.paybackMonths.toFixed(1)} months`}</p>
              <p className="pf-est-fig-l">
                {e.paybackMonths === null ? `on these numbers, the extra profit does not cover ${formatRupees(pricePaise)}` : `to pay back ${formatRupees(pricePaise)} from the extra profit`}
              </p>
              <div className="pf-est-rows pf-money-figs">
                <PropRow label="More bookings">
                  <span className="mono">{plain(e.moreBookings)}</span>
                  <span className="dim">{client ? "a month" : `a month, ${plain(n.visitors)} × ${plain(Math.round((n.after - n.rate) * 100) / 100)}%`}</span>
                </PropRow>
                <PropRow label="More revenue">
                  <span className="mono">{formatRupees(e.moreRevenuePaise)}</span>
                  <span className="dim">{client ? "a month" : `a month, at ${formatRupees(Math.round(n.order * 100))} each`}</span>
                </PropRow>
                <PropRow label="More profit">
                  <span className="mono">{formatRupees(e.moreProfitPaise)}</span>
                  <span className="dim">{client ? "a month" : `a month, at ${plain(n.margin)}%${maintenancePaise > 0 ? ", less maintenance" : ""}`}</span>
                </PropRow>
                <PropRow label="First year">
                  <span className="mono">{formatRupees(e.firstYearPaise)}</span>
                  <span className="dim">{client ? "after the build" : "after the build is paid for"}</span>
                </PropRow>
              </div>
            </>
          )}
        </div>
      </div>
      <p className="pf-est-foot">
        {client
          ? "Your numbers, except the rate after launch, which is our estimate. Change any of them to see your own."
          : `${shortName}'s numbers, except the rate after launch, which is our estimate.`}
      </p>
    </section>
  );
}
