import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { creditedTo, earned, groupOf, owedTo, paidOn, paidOut, shareOf, type Ledger, type Working } from "./share";

const w = (more: Partial<Working>): Working => ({ invoiceId: 1, number: "INV-26-27/001", projectId: "lumen", clientName: "Lumen", state: "paid", dueIso: "2026-10-01", paidIso: "2026-10-26", cameInPaise: 0, costsPaise: 0, sharePaise: 0, ...more });

describe("a referrer's share", () => {
  test("is 20% of what came in less outside costs, to the paisa and rounded down", () => {
    assert.equal(shareOf(1_00_000_00, 20_000_00), 16_000_00);
    assert.equal(shareOf(1_36_880_00, 16_880_00), 24_000_00);
    assert.equal(shareOf(104, 0), 20);
    assert.equal(shareOf(99, 0), 19);
    assert.equal(shareOf(4, 0), 0);
  });
  test("is nothing when the costs were more than the invoice", () => {
    assert.equal(shareOf(10_000_00, 10_000_01), 0);
    assert.equal(shareOf(10_000_00, 20_000_00), 0);
  });
  test("is earned on the day the last of it came in, and not before it is paid in full", () => {
    const p = (onIso: string) => ({ id: 1, receivedPaise: 1, tdsPaise: 0, onIso, method: "UPI" as const, reference: "", by: null, atIso: "", receipt: null });
    assert.equal(paidOn({ state: "paid", payments: [p("2026-10-26"), p("2026-09-01")] }), "2026-10-26");
    assert.equal(paidOn({ state: "part", payments: [p("2026-09-01")] }), null);
    assert.equal(paidOn({ state: "overdue", payments: [p("2026-09-01")] }), null);
  });
  test("counts in the financial year it was paid in, while owed is over all of them", () => {
    const l: Ledger = {
      workings: [w({ paidIso: "2026-03-31", sharePaise: 500 }), w({ paidIso: "2026-04-01", sharePaise: 700 }), w({ state: "issued", paidIso: null })],
      payouts: [{ paise: 500, onIso: "2026-04-02" }],
    };
    assert.deepEqual([earned(l, 2025), earned(l, 2026), earned(l), paidOut(l, 2025), paidOut(l, 2026), owedTo(l)], [500, 700, 1200, 0, 500, 700]);
    assert.equal(groupOf(l), "owed");
    assert.equal(groupOf({ ...l, payouts: [{ paise: 1200, onIso: "2026-04-02" }] }), "paid");
    assert.equal(groupOf({ ...l, payouts: [{ paise: 1300, onIso: "2026-04-02" }] }), "paid", "paid more than they earned since");
    assert.equal(groupOf({ workings: [w({ state: "issued", paidIso: null })], payouts: [] }), "none");
  });
  test("follows the client to their later projects, and not back to earlier ones or on to other clients", () => {
    const p = (id: string, day: number, referrerId: string | null = null, clientId = "lumen") => ({ id, clientId, referrerId, createdAt: new Date(2026, 0, day) });
    const by = creditedTo([p("before", 1), p("first", 2, "kunal"), p("second", 3), p("other", 4, "neha"), p("third", 5), p("tidal", 6, null, "tidal")]);
    assert.deepEqual([...by].sort(), [["first", "kunal"], ["other", "neha"], ["second", "kunal"], ["third", "neha"]]);
  });
});
