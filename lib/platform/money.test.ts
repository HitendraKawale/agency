import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { issuer, lumenMoney } from "./fixtures/invoices";
import { moneySummary } from "./money";

// The day the Doop frame "A3 Client — Money tab" was drawn on, so the figures match it.
const today = "2026-12-02";
const s = moneySummary(lumenMoney(today), issuer, today);

describe("moneySummary", () => {
  it("adds up Lumen's money the way the Money tab shows it", () => {
    assert.equal(s.totalPaise, 68_440_000);
    assert.equal(s.paidPaise, 13_688_000);
    assert.equal(s.tdsPaise, 1_160_000);
    assert.equal(s.overduePaise, 19_352_000);
    assert.equal(s.overdueDays, 2);
    assert.equal(s.toInvoicePaise, 35_400_000);
    assert.equal(s.maintenancePaise, 620_000);
  });
  it("puts each amount in its month, maintenance from the month after it starts", () => {
    assert.deepEqual(
      s.months.map((m) => [m.monthIso.slice(0, 7), m.paidPaise, m.owedPaise, m.laterPaise]),
      [
        ["2026-10", 13_688_000, 0, 0],
        ["2026-11", 0, 19_352_000, 0],
        ["2026-12", 0, 0, 35_400_000],
        ["2027-01", 0, 0, 731_600],
        ["2027-02", 0, 0, 731_600],
        ["2027-03", 0, 0, 731_600],
      ],
    );
  });
});
