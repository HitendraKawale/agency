import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { estimate } from "./estimate";

// Lumen's numbers, as the Doop frame "A3 Client — Proposal tab, estimate" shows them.
const lumen = { visitorsPerMonth: 18_000, ratePct: 2.1, rateAfterPct: 3, orderPaise: 120_000, marginPct: 60 };

describe("estimate", () => {
  it("works out Lumen's payback the way the frame shows it", () => {
    const e = estimate(lumen, 58_000_000, 620_000);
    assert.equal(e.moreBookings, 162);
    assert.equal(e.moreRevenuePaise, 19_440_000);
    assert.equal(e.moreProfitPaise, 11_044_000);
    assert.equal(e.paybackMonths?.toFixed(1), "5.3");
    assert.equal(e.firstYearPaise, 74_528_000);
  });
  it("never pays back when the rate does not move", () => {
    assert.equal(estimate({ ...lumen, rateAfterPct: 2.1 }, 58_000_000, 620_000).paybackMonths, null);
  });
});
