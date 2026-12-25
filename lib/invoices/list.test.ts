import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { lumenInvoices } from "@/lib/platform/fixtures/invoices";
import { buildInvoices, factsLine, figuresOf, tdsOf, yearsOf, type InvoiceView } from "./list";
import { stateOf } from "./status";
import type { InvoiceRecord } from "./record";

const today = "2026-12-02";
const [overdue, paid] = lumenInvoices(today) as [InvoiceRecord, InvoiceRecord];

/** An invoice made of the fixture's, with its state worked out again. */
function make(id: number, over: Partial<InvoiceRecord>): InvoiceRecord {
  const totalPaise = 10_00_000;
  const i = { ...overdue, facts: { ...overdue.facts, lines: [{ description: "Build", amountPaise: totalPaise }] }, id, number: `INV-26-27/0${id}`, tdsPct: null, totalPaise, issuedIso: "2026-11-30", dueIso: "2026-12-07", ...over };
  return { ...i, state: over.state ?? stateOf(i, today) };
}
const draft = make(20, { number: null, issuedIso: null, dueIso: null, createdIso: "2026-12-01" });
const part = make(21, { receivedPaise: 4_00_000, creditedPaise: 1_00_000, credits: [{ id: 30, number: "CN-26-27/001", totalPaise: 1_00_000, issuedIso: "2026-12-01" }], payments: [{ ...paid.payments[0]!, receivedPaise: 4_00_000, tdsPaise: 0 }] });
const credited = make(22, { creditedPaise: 10_00_000 });
const note = make(30, { kind: "credit", number: "CN-26-27/001", dueIso: null, totalPaise: 1_00_000, state: "credited", against: { id: 21, number: "INV-26-27/021" } });
const lastYear = make(23, { issuedIso: "2026-02-01", dueIso: "2026-02-08" });
const paidLastYear = make(24, { issuedIso: "2026-02-01", dueIso: "2026-02-08", receivedPaise: 10_00_000 });
const all = [draft, part, credited, note, lastYear, paidLastYear, overdue, paid];

const shape = (view: InvoiceView, year = 2026) => buildInvoices(all, view, year, today).map((g) => [g.state, g.rows.map((r) => r.id), g.totalPaise]);

describe("the invoices list", () => {
  it("groups a year by state, with what is owed as an unpaid group's total, and keeps older open ones in this year", () => {
    assert.deepEqual(shape("all"), [
      ["draft", [20], 10_00_000],
      ["part", [21], 5_00_000],
      ["overdue", [23, 14], 10_00_000 + 1_93_520_00],
      ["paid", [11], 1_36_880_00],
      ["credited", [22], 10_00_000],
    ]);
    assert.deepEqual(shape("all", 2025), [["overdue", [23], 10_00_000], ["paid", [24], 10_00_000]]);
  });
  it("shows every year's unpaid ones, and credit notes on their own", () => {
    assert.deepEqual(shape("unpaid", 2025).map(([, ids]) => ids), [[21], [23, 14]]);
    assert.deepEqual(shape("credit"), [["credited", [30], 1_00_000]]);
  });
  it("adds up what is owed, what is late, and the TDS of the year it was paid in", () => {
    assert.deepEqual(figuresOf(all, 2026), { unpaidPaise: 5_00_000 + 10_00_000 + 1_93_520_00, overduePaise: 10_00_000 + 1_93_520_00, tdsPaise: 11_600_00 });
    assert.equal(figuresOf(all, 2025).tdsPaise, 0);
    assert.deepEqual(yearsOf(all, today), [2026, 2025]);
  });
  it("says in a row what has happened to it", () => {
    assert.equal(factsLine(overdue, today), "Lumen Clinics · Build, 2 days late");
    assert.equal(factsLine({ ...part, email: "failed" }, today), "Lumen Clinics · Build, less ₹1,000 credit note, ₹4,000 paid, email didn't send");
    assert.equal(factsLine(note, today), "Lumen Clinics · Build, against INV-26-27/021");
  });
  it("expects TDS on what is left while it is unpaid, and shows what was held back once it is paid", () => {
    assert.equal(tdsOf(overdue), 16_400_00);
    assert.equal(tdsOf(part), null);
    assert.equal(tdsOf({ ...part, tdsPct: 2, tdsPaise: 50_00 }), 130_00);
    assert.equal(tdsOf(paid), 11_600_00);
  });
});
