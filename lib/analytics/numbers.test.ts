import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { InvoiceRecord } from "@/lib/invoices/record";
import { lumenInvoices } from "@/lib/platform/fixtures/invoices";
import { bySource, byTime, inPeriod, moneyOf, monthsOf, owing, paidByMonth, parsePeriod, share, tally, waitOf, waitsOf, type Deal } from "./numbers";

const deal = (projectId: string, askedIso: string, more: Partial<Deal> = {}): Deal => ({ projectId, source: "Contact form", askedIso, proposedIso: null, proposedPaise: 0, signedIso: null, signedPaise: 0, ...more });
const [any] = lumenInvoices("2026-12-02");
if (!any) throw new Error("no fixture invoice");
const invoice = (projectId: string, more: Partial<InvoiceRecord>): InvoiceRecord => ({ ...any, project: { ...any.project, id: projectId, clientId: projectId, clientName: projectId }, kind: "invoice", number: "INV-26-27/001", totalPaise: 100_00, creditedPaise: 0, receivedPaise: 0, tdsPaise: 0, payments: [], state: "issued", ...more });
const paid = (onIso: string, receivedPaise: number, tdsPaise = 0): InvoiceRecord["payments"][number] => ({ id: 1, receivedPaise, tdsPaise, onIso, method: "NEFT", reference: "", by: null, atIso: `${onIso}T06:00:00Z`, receipt: null });

const deals = [
  deal("a", "2026-03-31", { proposedIso: "2026-04-02", proposedPaise: 500_00, signedIso: "2026-04-10", signedPaise: 400_00 }),
  deal("b", "2026-04-01", { source: "Referral", proposedIso: "2026-04-01", proposedPaise: 900_00 }),
  deal("c", "2026-04-20"),
];
const invoices = [
  invoice("a", { receivedPaise: 88_00, tdsPaise: 2_00, creditedPaise: 10_00, state: "paid", payments: [paid("2026-05-04", 88_00, 2_00)] }),
  invoice("a", { number: null, state: "draft", totalPaise: 999_00 }),
  invoice("a", { kind: "credit", number: "CN-26-27/001", totalPaise: 10_00, state: "credited" }),
  invoice("b", { creditedPaise: 100_00, state: "credited" }),
  invoice("c", { totalPaise: 70_00, state: "overdue" }),
];

describe("the steps", () => {
  test("drafts and credit notes aren't invoiced, a credited invoice is nothing, and TDS counts as paid", () => {
    const t = tally(deals, moneyOf(invoices));
    assert.deepEqual(t, { requests: 3, proposal: { count: 2, paise: 1400_00 }, signed: { count: 1, paise: 400_00 }, invoiced: { count: 2, paise: 160_00 }, paid: { count: 1, paise: 90_00 } });
  });
  test("a small number of requests is a count, a larger one a percentage", () => {
    assert.deepEqual([share(3, 19), share(5, 20)], ["of 19", "25% of requests"]);
  });
  test("by source, the most requests first", () => {
    assert.deepEqual(bySource(deals, moneyOf(invoices)).map((l) => [l.label, l.tally.requests, l.tally.paid.paise]), [["Contact form", 2, 90_00], ["Referral", 1, 0]]);
  });
});

describe("periods", () => {
  test("a financial year is April to March", () => {
    assert.deepEqual([monthsOf(2026)[0], monthsOf(2026)[8], monthsOf(2026)[9], monthsOf(2026)[11]], ["2026-04", "2026-12", "2027-01", "2027-03"]);
    assert.deepEqual(deals.filter((d) => inPeriod(d.askedIso, { year: 2026, month: null })).map((d) => d.projectId), ["b", "c"]);
    assert.deepEqual(byTime(deals, new Map(), null).map((l) => [l.label, l.tally.requests]), [["2026-27", 2], ["2025-26", 1]]);
    assert.deepEqual(byTime(deals, new Map(), 2026).map((l) => [l.label, l.tally.requests]), [["April", 2]]);
  });
  test("anything else in the URL is this year", () => {
    assert.deepEqual(parsePeriod("2025", "2026-02", "2026-12-13"), { year: 2025, month: "2026-02" });
    assert.deepEqual(parsePeriod("2025", "2026-05", "2026-12-13"), { year: 2025, month: null }, "a month of another year");
    assert.deepEqual(parsePeriod("x", ["a"], "2026-12-13"), { year: 2026, month: null });
    assert.deepEqual(parsePeriod("all", "2026-05", "2026-12-13"), { year: null, month: null });
  });
  test("money counts on the day it came, whenever the request did", () => {
    assert.deepEqual(paidByMonth(invoices, 2026, "2026-06-02").map((b) => [b.label, b.paise]), [["Apr", 0], ["May", 90_00], ["Jun", 0]]);
    assert.deepEqual(paidByMonth(invoices, null, "2026-06-02").map((b) => [b.label, b.paise]), [["2026-27", 90_00]]);
  });
});

test("how long it took is the middle one", () => {
  assert.equal(waitOf([]), null);
  assert.deepEqual(waitOf([9, 1, 4]), { count: 3, median: 4, quickest: 1, slowest: 9 });
  assert.equal(waitOf([10, 2, 3, 100])?.median, 6.5);
  assert.deepEqual(waitsOf(deals).proposal, { count: 2, median: 1, quickest: 0, slowest: 2 });
});

test("who still owes us", () => {
  assert.deepEqual(owing(invoices).map((o) => [o.clientId, o.owedPaise, o.overduePaise]), [["c", 70_00, 70_00]]);
});
