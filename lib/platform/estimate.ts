// What a project could earn the client (Proposal tab): their own numbers in, the extra bookings, revenue and
// profit out, and how many months that profit takes to pay for the build. The working is shown beside each
// figure, so the client can check it; only the rate after launch is ours.

export type EstimateInputs = {
  visitorsPerMonth: number;
  /** percent of visitors who book today */
  ratePct: number;
  /** percent we expect to book after launch: our estimate, labelled as such */
  rateAfterPct: number;
  /** what one booking is worth to them, in paise */
  orderPaise: number;
  marginPct: number;
};

export type Estimate = {
  moreBookings: number;
  moreRevenuePaise: number;
  /** gross profit on the extra revenue, less maintenance, a month */
  moreProfitPaise: number;
  /** months for that profit to cover the price; null when it never does */
  paybackMonths: number | null;
  /** twelve months of extra profit, less the price */
  firstYearPaise: number;
};

export function estimate(i: EstimateInputs, pricePaise: number, maintenancePaise: number): Estimate {
  const moreBookings = Math.round((i.visitorsPerMonth * (i.rateAfterPct - i.ratePct)) / 100);
  const moreRevenuePaise = moreBookings * i.orderPaise;
  const moreProfitPaise = Math.round((moreRevenuePaise * i.marginPct) / 100) - maintenancePaise;
  return {
    moreBookings,
    moreRevenuePaise,
    moreProfitPaise,
    paybackMonths: moreProfitPaise > 0 ? pricePaise / moreProfitPaise : null,
    firstYearPaise: moreProfitPaise * 12 - pricePaise,
  };
}
